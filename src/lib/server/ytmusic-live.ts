import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type YTMusic from "ytmusic-api";
import type {
  AlbumSummary,
  HomeSection,
  HomeSectionItem,
  LiveHistoryEntry,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { formatTime, upgradeArtworkUrl } from "@/lib/format";
import { TtlLruCache } from "@/lib/server/lru-cache";

type YtmConstructRequest = (
  endpoint: string,
  body?: Record<string, unknown>,
  query?: Record<string, string>,
  client?: Record<string, unknown>
) => Promise<Record<string, unknown>>;

function invokeYtmRequest(
  yt: YTMusic,
  endpoint: string,
  body: Record<string, unknown>,
  query: Record<string, string> = {}
): Promise<Record<string, unknown>> {
  return (
    yt as unknown as { constructRequest: YtmConstructRequest }
  ).constructRequest(endpoint, body, query);
}

const RECORDED_HISTORY_CACHE = new TtlLruCache<string, LiveHistoryEntry[]>({
  maxEntries: 60,
  defaultTtlMs: 24 * 60 * 60 * 1000,
});
const DISK_HISTORY_DIR = path.join(os.tmpdir(), "lumina-live-history-v1");

function getDiskScopeFile(scopeKey: string): string {
  const safeHash = crypto.createHash("sha256").update(scopeKey).digest("hex").slice(0, 24);
  return path.join(DISK_HISTORY_DIR, `${safeHash}.json`);
}

function readDiskHistory(scopeKey: string): LiveHistoryEntry[] {
  try {
    const file = getDiskScopeFile(scopeKey);
    if (!fs.existsSync(file)) return [];
    const raw = fs.readFileSync(file, "utf8");
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as LiveHistoryEntry[]) : [];
  } catch {
    return [];
  }
}

function writeDiskHistory(scopeKey: string, entries: LiveHistoryEntry[]): void {
  try {
    fs.mkdirSync(DISK_HISTORY_DIR, { recursive: true });
    const file = getDiskScopeFile(scopeKey);
    fs.writeFileSync(file, JSON.stringify(entries.slice(0, 36)), "utf8");
  } catch {
    // Non-fatal fallback to in-memory LRU cache
  }
}

export function makeLiveScopeKey(
  userEmail: string | null | undefined
): string {
  const emailPart = userEmail ? userEmail.trim().toLowerCase() : "anon";
  return emailPart || "anon";
}

export function normalizeHistoryKey(
  kind: LiveHistoryEntry["kind"],
  id: string
): string {
  if (kind === "playlist" || kind === "synced-playlist") {
    return `playlist:${id.replace(/^VL/, "")}`;
  }
  return `${kind}:${id}`;
}

export function getRecordedHistoryBuffer(scopeKeys: string[]): LiveHistoryEntry[] {
  const merged: LiveHistoryEntry[] = [];
  const seen = new Set<string>();
  for (const scope of scopeKeys) {
    let list = RECORDED_HISTORY_CACHE.get(scope);
    if (!list) {
      list = readDiskHistory(scope);
      if (list.length > 0) {
        RECORDED_HISTORY_CACHE.set(scope, list);
      }
    }
    for (const item of list) {
      const k = normalizeHistoryKey(item.kind, item.id);
      if (seen.has(k)) continue;
      seen.add(k);
      merged.push(item);
    }
  }
  return merged.sort((a, b) => b.timestamp - a.timestamp);
}

export function pushRecordedHistoryBuffer(
  scopeKeys: string[],
  entry: LiveHistoryEntry
): void {
  const canonical = normalizeHistoryKey(entry.kind, entry.id);
  for (const scope of scopeKeys) {
    const prev = RECORDED_HISTORY_CACHE.get(scope) ?? readDiskHistory(scope);
    const next = [
      entry,
      ...prev.filter((item) => normalizeHistoryKey(item.kind, item.id) !== canonical),
    ].slice(0, 36);
    RECORDED_HISTORY_CACHE.set(scope, next);
    writeDiskHistory(scope, next);
  }
}

function parseDurationText(text: string | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!/^\d{1,2}(:\d{2}){1,2}$/.test(trimmed)) return 0;
  const parts = trimmed.split(":").reverse().map((n) => Number(n));
  return (parts[0] || 0) + (parts[1] || 0) * 60 + (parts[2] || 0) * 3600;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectRunsText(node: any): string {
  const runs = node?.runs;
  if (Array.isArray(runs)) {
    return runs.map((r) => String(r?.text ?? "")).join("").trim();
  }
  if (typeof node?.simpleText === "string") return node.simpleText.trim();
  if (typeof node?.text === "string") return node.text.trim();
  return "";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractBestThumbUrl(renderer: any): string {
  const lists = [
    renderer?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
    renderer?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails,
    renderer?.thumbnail?.thumbnails,
  ];
  for (const thumbs of lists) {
    if (!Array.isArray(thumbs) || thumbs.length === 0) continue;
    const sorted = [...thumbs].sort(
      (a, b) => Number(b?.width ?? 0) - Number(a?.width ?? 0)
    );
    const url = String(sorted[0]?.url ?? "");
    if (url) return upgradeArtworkUrl(url, 600);
  }
  return "";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseResponsiveHistoryRow(renderer: any, ts: number): LiveHistoryEntry | null {
  if (!renderer || typeof renderer !== "object") return null;

  const flexCols = Array.isArray(renderer.flexColumns)
    ? renderer.flexColumns
    : [];
  const titleCol = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const subCol = flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const albumCol = flexCols[2]?.musicResponsiveListItemFlexColumnRenderer?.text;

  const videoId: string =
    renderer?.playlistItemData?.videoId ||
    renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    titleCol?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ||
    renderer?.navigationEndpoint?.watchEndpoint?.videoId ||
    "";

  const navEndpoint =
    titleCol?.runs?.[0]?.navigationEndpoint ?? renderer?.navigationEndpoint;
  const browseEndpoint = navEndpoint?.browseEndpoint;
  const browseId: string = String(browseEndpoint?.browseId ?? "");
  const pageType: string = String(
    browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType ?? ""
  );

  const title = collectRunsText(titleCol);
  const thumb = extractBestThumbUrl(renderer);
  const thumbHigh = thumb ? upgradeArtworkUrl(thumb, 1080) : "";

  if (videoId && !title) {
    return null;
  }

  const isExplicit = Array.isArray(renderer?.badges)
    ? renderer.badges.some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (b: any) =>
          b?.musicInlineBadgeRenderer?.icon?.iconType === "MUSIC_EXPLICIT_BADGE"
      )
    : false;

  if (videoId) {
    const subRuns = Array.isArray(subCol?.runs) ? subCol.runs : [];
    const artists: Array<{ id: string | null; name: string }> = [];
    let album: { id: string | null; name: string } | null = null;
    let durationSeconds = 0;

    for (const run of subRuns) {
      const txt = String(run?.text ?? "").trim();
      if (!txt || txt === "•" || txt === "," || txt === "&") continue;
      const runPage =
        run?.navigationEndpoint?.browseEndpoint
          ?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig
          ?.pageType ?? "";
      const runBrowse = run?.navigationEndpoint?.browseEndpoint?.browseId ?? null;
      if (runPage === "MUSIC_PAGE_TYPE_ALBUM") {
        album = { id: runBrowse, name: txt };
      } else if (
        runPage === "MUSIC_PAGE_TYPE_ARTIST" ||
        runPage === "MUSIC_PAGE_TYPE_USER_CHANNEL"
      ) {
        artists.push({ id: runBrowse, name: txt });
      } else if (!durationSeconds && parseDurationText(txt) > 0) {
        durationSeconds = parseDurationText(txt);
      }
    }

    const fixedDuration = parseDurationText(
      collectRunsText(
        renderer?.fixedColumns?.[0]?.musicResponsiveListItemFixedColumnRenderer
          ?.text
      )
    );
    if (fixedDuration > 0) durationSeconds = fixedDuration;

    if (!album && albumCol) {
      const albText = collectRunsText(albumCol);
      const albId =
        albumCol?.runs?.[0]?.navigationEndpoint?.browseEndpoint?.browseId ?? null;
      if (albText) album = { id: albId, name: albText };
    }

    const artistName =
      artists.length > 0
        ? artists.map((a) => a.name).join(", ")
        : collectRunsText(subCol).split("•")[0]?.trim() || "YouTube Music";

    const track: Track = {
      videoId,
      title: title || "Untitled Track",
      artist: artistName,
      artists: artists.length > 0 ? artists : [{ id: null, name: artistName }],
      album,
      durationSeconds,
      durationLabel: durationSeconds > 0 ? formatTime(durationSeconds) : "0:00",
      thumbnail: thumb,
      thumbnailHigh: thumbHigh || thumb,
      explicit: isExplicit,
      source: "ytmusic",
    };

    return {
      key: normalizeHistoryKey("song", track.videoId),
      kind: "song",
      id: track.videoId,
      title: track.title,
      subtitle: track.artist,
      thumbnail: track.thumbnail,
      explicit: track.explicit,
      timestamp: ts,
      source: "ytmusic",
      track,
    };
  }

  if (browseId && pageType === "MUSIC_PAGE_TYPE_ALBUM") {
    const artist = collectRunsText(subCol).split("•")[0]?.trim() || "Album";
    const album: AlbumSummary = {
      browseId,
      title: title || "Album",
      artist,
      thumbnail: thumb,
      type: "Album",
      explicit: isExplicit,
    };
    return {
      key: normalizeHistoryKey("album", browseId),
      kind: "album",
      id: browseId,
      title: album.title,
      subtitle: album.artist,
      thumbnail: thumb,
      explicit: isExplicit,
      timestamp: ts,
      source: "ytmusic",
      album,
    };
  }

  if (browseId && pageType === "MUSIC_PAGE_TYPE_PLAYLIST") {
    const playlistId = browseId.replace(/^VL/, "");
    const author = collectRunsText(subCol) || "YouTube Music";
    const playlist: PlaylistSummary = {
      playlistId,
      browseId,
      title: title || "Playlist",
      author,
      thumbnail: thumb,
    };
    return {
      key: normalizeHistoryKey("synced-playlist", playlistId),
      kind: "synced-playlist",
      id: playlistId,
      title: playlist.title,
      subtitle: author,
      thumbnail: thumb,
      timestamp: ts,
      source: "ytmusic",
      playlist,
    };
  }

  return null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseTwoRowHistoryCard(renderer: any, ts: number): LiveHistoryEntry | null {
  if (!renderer || typeof renderer !== "object") return null;
  const title = collectRunsText(renderer.title);
  if (!title) return null;

  const navEndpoint = renderer.navigationEndpoint;
  const watchVideoId: string =
    navEndpoint?.watchEndpoint?.videoId ||
    renderer?.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    "";
  const browseId: string = String(navEndpoint?.browseEndpoint?.browseId ?? "");
  const watchPlaylistId: string = String(
    navEndpoint?.watchPlaylistEndpoint?.playlistId ?? ""
  );
  const pageType: string = String(
    navEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType ?? ""
  );
  const subtitle = collectRunsText(renderer.subtitle) || "YouTube Music";
  const thumb = extractBestThumbUrl(renderer);
  const thumbHigh = thumb ? upgradeArtworkUrl(thumb, 1080) : "";

  if (watchVideoId) {
    const artist = subtitle.split("•")[0]?.trim() || "YouTube Music";
    const track: Track = {
      videoId: watchVideoId,
      title,
      artist,
      artists: [{ id: null, name: artist }],
      album: null,
      durationSeconds: 0,
      durationLabel: "0:00",
      thumbnail: thumb,
      thumbnailHigh: thumbHigh || thumb,
      source: "ytmusic",
    };
    return {
      key: normalizeHistoryKey("song", watchVideoId),
      kind: "song",
      id: watchVideoId,
      title,
      subtitle: artist,
      thumbnail: thumb,
      timestamp: ts,
      source: "ytmusic",
      track,
    };
  }

  if (browseId && pageType === "MUSIC_PAGE_TYPE_ALBUM") {
    const artist = subtitle.split("•").pop()?.trim() || subtitle || "Album";
    const album: AlbumSummary = {
      browseId,
      title,
      artist,
      thumbnail: thumb,
      type: "Album",
    };
    return {
      key: normalizeHistoryKey("album", browseId),
      kind: "album",
      id: browseId,
      title,
      subtitle: artist,
      thumbnail: thumb,
      timestamp: ts,
      source: "ytmusic",
      album,
    };
  }

  if (
    (browseId && pageType === "MUSIC_PAGE_TYPE_PLAYLIST") ||
    watchPlaylistId
  ) {
    const playlistId = (browseId || watchPlaylistId).replace(/^VL/, "");
    const playlist: PlaylistSummary = {
      playlistId,
      browseId: browseId || `VL${playlistId}`,
      title,
      author: subtitle,
      thumbnail: thumb,
    };
    return {
      key: normalizeHistoryKey("synced-playlist", playlistId),
      kind: "synced-playlist",
      id: playlistId,
      title,
      subtitle,
      thumbnail: thumb,
      timestamp: ts,
      source: "ytmusic",
      playlist,
    };
  }

  return null;
}

/**
 * Directly parses YouTube Music's `FEmusic_home` (and its continuation pages)
 * without Zod strictness dropping personalized mixes, covers, remixes, videos,
 * multi-row grids, or straplines.
 */
export async function fetchYtMusicHomeSections(
  yt: YTMusic
): Promise<HomeSection[]> {
  const initial = await invokeYtmRequest(yt, "browse", {
    browseId: "FEmusic_home",
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sectionContainers: any[] = [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rootSlr = (initial as any)?.contents?.singleColumnBrowseResultsRenderer
    ?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer;

  if (Array.isArray(rootSlr?.contents)) {
    sectionContainers.push(...rootSlr.contents);
  }

  let nextToken: string | undefined =
    rootSlr?.continuations?.[0]?.nextContinuationData?.continuation;

  for (let pageIdx = 0; pageIdx < 3 && nextToken; pageIdx++) {
    const contRes = await invokeYtmRequest(
      yt,
      "browse",
      {},
      { continuation: nextToken, type: "next" }
    ).catch(() => null);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const contSlr = (contRes as any)?.continuationContents?.sectionListContinuation;
    if (!contSlr) break;
    if (Array.isArray(contSlr.contents)) {
      sectionContainers.push(...contSlr.contents);
    }
    nextToken = contSlr?.continuations?.[0]?.nextContinuationData?.continuation;
  }

  const now = Date.now();
  const sections: HomeSection[] = [];

  for (let sIdx = 0; sIdx < sectionContainers.length; sIdx++) {
    const holder = sectionContainers[sIdx];
    const shelf =
      holder?.musicCarouselShelfRenderer ||
      holder?.musicShelfRenderer ||
      holder?.gridRenderer;
    if (!shelf || (!Array.isArray(shelf.contents) && !Array.isArray(shelf.items))) {
      continue;
    }

    const header =
      shelf.header?.musicCarouselShelfBasicHeaderRenderer ||
      shelf.header?.musicShelfBasicHeaderRenderer ||
      shelf.header?.gridHeaderRenderer;
    const title = collectRunsText(header?.title) || collectRunsText(shelf.title);
    if (!title) continue;
    const strapline = collectRunsText(header?.strapline) || undefined;
    const rawChildren = Array.isArray(shelf.contents)
      ? shelf.contents
      : Array.isArray(shelf.items)
        ? shelf.items
        : [];

    const items: HomeSectionItem[] = [];
    let hasResponsiveRow = false;

    for (let cIdx = 0; cIdx < rawChildren.length; cIdx++) {
      const child = rawChildren[cIdx];
      if (!child || typeof child !== "object") continue;

      let parsed: LiveHistoryEntry | null = null;
      if (child.musicResponsiveListItemRenderer) {
        hasResponsiveRow = true;
        parsed = parseResponsiveHistoryRow(
          child.musicResponsiveListItemRenderer,
          now - items.length * 1000
        );
      } else if (child.musicTwoRowItemRenderer) {
        const twoRow = child.musicTwoRowItemRenderer;
        const pageType: string = String(
          twoRow?.navigationEndpoint?.browseEndpoint
            ?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig
            ?.pageType ?? ""
        );
        const artistBrowseId: string = String(
          twoRow?.navigationEndpoint?.browseEndpoint?.browseId ?? ""
        );
        if (pageType === "MUSIC_PAGE_TYPE_ARTIST" && artistBrowseId) {
          const artistName = collectRunsText(twoRow.title);
          const thumb = extractBestThumbUrl(twoRow);
          if (artistName) {
            items.push({
              kind: "artist",
              id: artistBrowseId,
              title: artistName,
              subtitle: collectRunsText(twoRow.subtitle) || "Artist",
              thumbnail: thumb,
              artist: {
                browseId: artistBrowseId,
                name: artistName,
                thumbnail: thumb,
              },
            });
            continue;
          }
        }
        parsed = parseTwoRowHistoryCard(twoRow, now - items.length * 1000);
      }

      if (!parsed) continue;
      if (parsed.kind === "song" && parsed.track) {
        items.push({
          kind: "song",
          id: parsed.track.videoId,
          title: parsed.track.title,
          subtitle: parsed.track.artist,
          thumbnail: parsed.track.thumbnail,
          track: parsed.track,
        });
      } else if (parsed.kind === "album" && parsed.album) {
        items.push({
          kind: "album",
          id: parsed.album.browseId,
          title: parsed.album.title,
          subtitle: parsed.album.artist,
          thumbnail: parsed.album.thumbnail,
          album: parsed.album,
        });
      } else if (parsed.playlist) {
        items.push({
          kind: "playlist",
          id: parsed.playlist.playlistId,
          title: parsed.playlist.title,
          subtitle: parsed.playlist.author || "Playlist",
          thumbnail: parsed.playlist.thumbnail,
          playlist: parsed.playlist,
        });
      }
    }

    if (items.length === 0) continue;

    const numPerCol = Number(shelf.numItemsPerColumn ?? 0);
    const allSongs = items.every((item) => item.kind === "song");
    const isMultiRowTrackShelf =
      (numPerCol >= 2 && allSongs) || (hasResponsiveRow && allSongs);

    sections.push({
      id: `home-${sIdx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title,
      subtitle: strapline,
      layout: isMultiRowTrackShelf ? "quick-picks" : "carousel",
      items,
    });
  }

  return sections;
}
