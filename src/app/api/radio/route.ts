import { NextRequest, NextResponse } from "next/server";
import type { Track } from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";
import { getYtMusic, normalizeSong } from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RADIO_CACHE = new TtlLruCache<string, Track[]>({
  maxEntries: 200,
  defaultTtlMs: 10 * 60 * 1000,
});

export async function GET(request: NextRequest) {
  const videoId = request.nextUrl.searchParams.get("videoId")?.trim() ?? "";
  const fallbackQuery = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (!videoId) {
    return NextResponse.json(
      { error: "Missing videoId parameter", tracks: [] },
      { status: 400 }
    );
  }

  const cached = RADIO_CACHE.get(videoId);
  if (
    cached &&
    cached.length > 0 &&
    cached.every(
      (t) =>
        t.title.trim().length > 0 &&
        (!t.thumbnail || !t.thumbnail.includes("meh_mini"))
    )
  ) {
    return NextResponse.json({
      videoId,
      tracks: cached,
      cached: true,
    });
  }

  try {
    const yt = await getYtMusic();

    let tracks: Track[] = [];
    try {
      const upNext = await yt.getUpNexts(videoId);
      tracks = upNext
        .map((u) => normalizeSong(u))
        .filter((t): t is Track => Boolean(t && t.title.trim().length > 0));
    } catch {
      tracks = [];
    }

    // If InnerTube's RDAMVM queue returned unavailable/placeholder rows, fall back
    // seamlessly to an artist/track search mix so radio & Quick Picks never go blank.
    if (tracks.length < 4 && fallbackQuery) {
      const fallbackRaw = await yt.searchSongs(fallbackQuery, { limit: 18 });
      const fallbackTracks = fallbackRaw
        .map((s) => normalizeSong(s))
        .filter(
          (t): t is Track =>
            Boolean(t && t.videoId !== videoId && t.title.trim().length > 0)
        );
      const seen = new Set(tracks.map((t) => t.videoId));
      for (const ft of fallbackTracks) {
        if (!seen.has(ft.videoId)) {
          seen.add(ft.videoId);
          tracks.push(ft);
        }
      }
    }

    if (tracks.length >= 4) {
      RADIO_CACHE.set(videoId, tracks);
    }

    return NextResponse.json({
      videoId,
      tracks,
      cached: false,
    });
  } catch (error) {
    console.error("[/api/radio] error:", error);
    return NextResponse.json(
      { videoId, tracks: [], error: "Unable to load related tracks." },
      { status: 200 }
    );
  }
}
