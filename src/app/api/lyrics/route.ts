import { NextRequest, NextResponse } from "next/server";
import type { LyricLine, LyricsResponse } from "@/types/music";
import { parseSyncedLrc, sanitizeTitleForLyrics } from "@/lib/format";
import { TtlLruCache } from "@/lib/server/lru-cache";
import { getYtMusic } from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const LYRICS_CACHE = new TtlLruCache<string, LyricsResponse>({
  maxEntries: 500,
  defaultTtlMs: 24 * 60 * 60 * 1000,
});

interface LrcLibRecord {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
}

const LRCLIB_HEADERS = {
  "User-Agent": "LuminaMusic/1.0 (https://localhost)",
};

function normText(value: string | undefined | null): string {
  return (value ?? "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function artistMatches(candidateArtist: string | undefined, targetArtist: string): boolean {
  const c = normText(candidateArtist);
  const t = normText(targetArtist);
  if (!c || !t) return false;
  if (c.includes(t) || t.includes(c)) return true;
  const targetTokens = t.split(" ").filter((w) => w.length >= 3);
  return targetTokens.some((tok) => c.includes(tok));
}

function recordToResponse(record: LrcLibRecord): LyricsResponse | null {
  if (record.instrumental) {
    return {
      found: true,
      synced: false,
      instrumental: true,
      trackName: record.trackName,
      artistName: record.artistName,
      source: "lrclib",
      lines: [],
    };
  }

  if (record.syncedLyrics) {
    const lines = parseSyncedLrc(record.syncedLyrics);
    if (lines.length > 0) {
      return {
        found: true,
        synced: true,
        trackName: record.trackName,
        artistName: record.artistName,
        source: "lrclib",
        lines,
        plainLyrics: record.plainLyrics,
      };
    }
  }

  if (record.plainLyrics) {
    const lines: LyricLine[] = record.plainLyrics
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((text, idx) => ({
        timeMs: idx * 3500,
        timeSeconds: idx * 3.5,
        text,
      }));
    if (lines.length > 0) {
      return {
        found: true,
        synced: false,
        trackName: record.trackName,
        artistName: record.artistName,
        source: "lrclib",
        lines,
        plainLyrics: record.plainLyrics,
      };
    }
  }

  return null;
}

async function queryLrcLibExact(
  trackName: string,
  artistName: string,
  durationSec: number
): Promise<LyricsResponse | null> {
  try {
    const params = new URLSearchParams({
      track_name: trackName,
      artist_name: artistName,
    });
    if (Number.isFinite(durationSec) && durationSec > 0) {
      params.set("duration", String(Math.round(durationSec)));
    }
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: LRCLIB_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    if (res.ok) {
      const record = (await res.json()) as LrcLibRecord;
      return recordToResponse(record);
    }
  } catch {
    // Ignore and continue to search
  }
  return null;
}

async function queryLrcLibSearch(
  params: URLSearchParams,
  cleanTitle: string,
  allArtistTargets: string[],
  durationSec: number,
  requireArtistMatch: boolean
): Promise<LyricsResponse | null> {
  try {
    const res = await fetch(`https://lrclib.net/api/search?${params.toString()}`, {
      headers: LRCLIB_HEADERS,
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;

    const candidates = (await res.json()) as LrcLibRecord[];
    if (!Array.isArray(candidates) || candidates.length === 0) return null;

    const normClean = normText(cleanTitle);
    const scored = candidates
      .map((rec) => {
        const mapped = recordToResponse(rec);
        if (!mapped) return null;
        const aMatch = allArtistTargets.some((t) =>
          artistMatches(rec.artistName, t)
        );
        if (requireArtistMatch && allArtistTargets.length > 0 && !aMatch) {
          return null;
        }
        const recTitle = normText(rec.trackName);
        const exactTitle = recTitle === normClean ? 3 : recTitle.includes(normClean) ? 1 : 0;
        const syncedScore = mapped.synced ? 4 : 0;
        const durationBonus =
          durationSec > 0 && rec.duration
            ? Math.max(0, 3 - Math.abs(rec.duration - durationSec) / 5)
            : 0;
        return {
          mapped,
          score: syncedScore + (aMatch ? 4 : 0) + exactTitle + durationBonus,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x))
      .sort((a, b) => b.score - a.score);

    return scored[0]?.mapped ?? null;
  } catch {
    return null;
  }
}

async function queryYouTubeMusicLyrics(
  _request: NextRequest,
  videoId: string,
  rawTitle: string,
  rawArtist: string
): Promise<LyricsResponse | null> {
  if (!videoId) return null;

  let yt: Awaited<ReturnType<typeof getYtMusic>>;
  try {
    yt = await getYtMusic();
  } catch {
    return null;
  }

  // 1. Try YouTube Music time-synced lyrics in its own try/catch
  try {
    if (typeof yt.getTimedLyrics === "function") {
      const timed = await yt.getTimedLyrics(videoId);
      if (Array.isArray(timed) && timed.length > 0) {
        return {
          found: true,
          synced: true,
          trackName: rawTitle,
          artistName: rawArtist,
          source: "ytmusic",
          lines: timed.map((line) => ({
            timeMs: line.startTime,
            timeSeconds: line.startTime / 1000,
            text: line.text,
          })),
        };
      }
    }
  } catch {
    // Fall through cleanly to plain getLyrics
  }

  // 2. Always attempt plain official YTM lyrics independently
  try {
    const plain = await yt.getLyrics(videoId);
    if (Array.isArray(plain) && plain.length > 0) {
      const cleaned = plain.map((t) => t.trim()).filter(Boolean);
      if (cleaned.length > 0) {
        return {
          found: true,
          synced: false,
          trackName: rawTitle,
          artistName: rawArtist,
          source: "ytmusic",
          lines: cleaned.map((text, idx) => ({
            timeMs: idx * 3500,
            timeSeconds: idx * 3.5,
            text,
          })),
          plainLyrics: cleaned.join("\n"),
        };
      }
    }
  } catch {
    // No YTM lyrics available
  }

  return null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const rawTitle = searchParams.get("title")?.trim() ?? "";
  const rawArtist = searchParams.get("artist")?.trim() ?? "";
  const durationSec = Number(searchParams.get("duration") ?? "0");
  const videoId = searchParams.get("videoId")?.trim() ?? "";

  if (!rawTitle) {
    return NextResponse.json({
      found: false,
      synced: false,
      source: "none",
      lines: [],
    } satisfies LyricsResponse);
  }

  const cleanTitle = sanitizeTitleForLyrics(rawTitle) || rawTitle;
  const artistList = rawArtist
    .split(",")
    .map((a) => a.trim())
    .filter(Boolean);
  const primaryArtist = artistList[0] || rawArtist;
  const cacheKey = `${primaryArtist.toLowerCase()}::${cleanTitle.toLowerCase()}::${videoId}`;

  const cached = LYRICS_CACHE.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  // Strip "Artist - Title" prefix if YouTube video title repeats the artist
  const strippedPrefix =
    cleanTitle.includes(" - ") && primaryArtist
      ? cleanTitle
          .replace(
            new RegExp(`^${primaryArtist.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*-\\s*`, "i"),
            ""
          )
          .trim()
      : cleanTitle;
  const titleQuery = strippedPrefix || cleanTitle;

  let bestPlainFallback: LyricsResponse | null = null;

  // 1. Exact LRCLIB lookup (ignoring YT Music album quirks)
  const exact = await queryLrcLibExact(titleQuery, primaryArtist, durationSec);
  if (exact?.synced || exact?.instrumental) {
    LYRICS_CACHE.set(cacheKey, exact);
    return NextResponse.json(exact);
  }
  if (exact) bestPlainFallback = exact;

  // 2. Fuzzy LRCLIB combined search
  if (!bestPlainFallback) {
    const fuzzy = await queryLrcLibSearch(
      new URLSearchParams({ q: `${titleQuery} ${primaryArtist}`.trim() }),
      titleQuery,
      artistList,
      durationSec,
      false
    );
    if (fuzzy?.synced || fuzzy?.instrumental) {
      LYRICS_CACHE.set(cacheKey, fuzzy);
      return NextResponse.json(fuzzy);
    }
    if (fuzzy) bestPlainFallback = fuzzy;
  }

  // 3. Track-name-only LRCLIB search verified by artist match
  if (!bestPlainFallback) {
    const byTrack = await queryLrcLibSearch(
      new URLSearchParams({ track_name: titleQuery }),
      titleQuery,
      artistList,
      durationSec,
      true
    );
    if (byTrack?.synced || byTrack?.instrumental) {
      LYRICS_CACHE.set(cacheKey, byTrack);
      return NextResponse.json(byTrack);
    }
    if (byTrack) bestPlainFallback = byTrack;
  }

  // 4. YouTube Music native lyrics (upgrades plain LRCLIB to timed, or fills missing)
  let ytmLyrics: LyricsResponse | null = null;
  try {
    ytmLyrics = await queryYouTubeMusicLyrics(
      request,
      videoId,
      rawTitle,
      rawArtist
    );
  } catch {
    ytmLyrics = null;
  }
  if (ytmLyrics?.synced) {
    LYRICS_CACHE.set(cacheKey, ytmLyrics);
    return NextResponse.json(ytmLyrics);
  }

  const finalResult = bestPlainFallback ?? ytmLyrics;
  if (finalResult) {
    LYRICS_CACHE.set(cacheKey, finalResult);
    return NextResponse.json(finalResult);
  }

  return NextResponse.json({
    found: false,
    synced: false,
    source: "none",
    lines: [],
  } satisfies LyricsResponse);
}
