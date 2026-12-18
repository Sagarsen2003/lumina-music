import { NextRequest, NextResponse } from "next/server";
import type { HomeSection, HomeSectionItem } from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";
import {
  getYtMusic,
  normalizeAlbum,
  normalizeArtist,
  normalizePlaylist,
  normalizeSong,
} from "@/lib/server/ytmusic-client";
import { fetchYtMusicHomeSections } from "@/lib/server/ytmusic-live";
import { warmStreamExtractor } from "@/lib/server/stream-extractor";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const HOME_SWR_CACHE = new TtlLruCache<string, HomeSection[]>({
  maxEntries: 30,
  defaultTtlMs: 90 * 1000, // 90s fresh so YT Music Home updates stay responsive
  staleGraceMs: 10 * 60 * 1000,
});

const REVALIDATING = new Set<string>();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function mapHomeContents(contents: any[]): HomeSectionItem[] {
  const items: HomeSectionItem[] = [];
  for (const item of contents) {
    if (!item || typeof item !== "object") continue;

    if ((item.type === "SONG" || item.type === "VIDEO") && item.videoId) {
      const track = normalizeSong(item);
      if (track) {
        items.push({
          kind: "song",
          id: track.videoId,
          title: track.title,
          subtitle: track.artist,
          thumbnail: track.thumbnail,
          track,
        });
      }
    } else if (item.type === "ALBUM" && item.albumId) {
      const album = normalizeAlbum(item);
      if (album) {
        items.push({
          kind: "album",
          id: album.browseId,
          title: album.title,
          subtitle: album.year ? `${album.artist} · ${album.year}` : album.artist,
          thumbnail: album.thumbnail,
          album,
        });
      }
    } else if (item.type === "PLAYLIST" && item.playlistId) {
      const playlist = normalizePlaylist(item);
      if (playlist) {
        items.push({
          kind: "playlist",
          id: playlist.playlistId,
          title: playlist.title,
          subtitle: playlist.author || "Playlist",
          thumbnail: playlist.thumbnail,
          playlist,
        });
      }
    } else if (item.type === "ARTIST" && item.artistId) {
      const artist = normalizeArtist(item);
      if (artist) {
        items.push({
          kind: "artist",
          id: artist.browseId,
          title: artist.name,
          subtitle: "Artist",
          thumbnail: artist.thumbnail,
          artist,
        });
      }
    }
  }
  return items;
}

async function loadSections(tab: string): Promise<HomeSection[]> {
  const yt = await getYtMusic();

  if (tab === "new") {
    const [newAlbums, chartSongs, topPlaylists] = await Promise.allSettled([
      yt.searchAlbums("new music releases 2026", { limit: 12 }),
      yt.searchSongs("top global hits 2026", { limit: 12 }),
      yt.searchPlaylists("new music daily", { limit: 10 }),
    ]);

    const sections: HomeSection[] = [];

    if (newAlbums.status === "fulfilled" && newAlbums.value.length > 0) {
      const items = newAlbums.value
        .map(normalizeAlbum)
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((album) => ({
          kind: "album" as const,
          id: album.browseId,
          title: album.title,
          subtitle: album.year ? `${album.artist} · ${album.year}` : album.artist,
          thumbnail: album.thumbnail,
          album,
        }));
      if (items.length > 0) {
        sections.push({
          id: "new-albums",
          title: "New Releases",
          subtitle: "Fresh albums & EPs curated for spatial listening",
          layout: "carousel",
          items,
        });
      }
    }

    if (chartSongs.status === "fulfilled" && chartSongs.value.length > 0) {
      const items = chartSongs.value
        .map(normalizeSong)
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
        .map((track) => ({
          kind: "song" as const,
          id: track.videoId,
          title: track.title,
          subtitle: track.artist,
          thumbnail: track.thumbnail,
          track,
        }));
      if (items.length > 0) {
        sections.push({
          id: "trending-songs",
          title: "Rising Charts",
          subtitle: "What listeners are replaying right now",
          layout: "quick-picks",
          items,
        });
      }
    }

    if (topPlaylists.status === "fulfilled" && topPlaylists.value.length > 0) {
      const items = topPlaylists.value
        .map(normalizePlaylist)
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((playlist) => ({
          kind: "playlist" as const,
          id: playlist.playlistId,
          title: playlist.title,
          subtitle: playlist.author || "Editorial Mix",
          thumbnail: playlist.thumbnail,
          playlist,
        }));
      if (items.length > 0) {
        sections.push({
          id: "fresh-playlists",
          title: "Updated Playlists",
          subtitle: "Daily mixes & seasonal mood selections",
          layout: "carousel",
          items,
        });
      }
    }

    return sections;
  }

  if (tab === "radio") {
    const [lofi, electronic, pop, jazz] = await Promise.allSettled([
      yt.searchSongs("chill lofi beats ambient", { limit: 8 }),
      yt.searchSongs("synthwave electronic night drive", { limit: 8 }),
      yt.searchSongs("indie pop alternative hits", { limit: 8 }),
      yt.searchSongs("late night jazz neo soul", { limit: 8 }),
    ]);

    const buildStation = (
      id: string,
      title: string,
      subtitle: string,
      res: PromiseSettledResult<Awaited<ReturnType<typeof yt.searchSongs>>>
    ): HomeSection | null => {
      if (res.status !== "fulfilled" || res.value.length === 0) return null;
      const items = res.value
        .map(normalizeSong)
        .filter((t): t is NonNullable<typeof t> => Boolean(t))
        .map((track) => ({
          kind: "song" as const,
          id: track.videoId,
          title: track.title,
          subtitle: track.artist,
          thumbnail: track.thumbnail,
          track,
        }));
      if (items.length === 0) return null;
      return {
        id,
        title,
        subtitle,
        layout: "carousel",
        items,
      };
    };

    return [
      buildStation("station-chill", "Spatial Chill Radio", "Warm ambient & lo-fi textures", lofi),
      buildStation("station-midnight", "Midnight Drive 27", "Synthwave, electronic & neon pulse", electronic),
      buildStation("station-indie", "Alternative & Indie Mix", "Crisp guitars & modern storytelling", pop),
      buildStation("station-soul", "Velvet Jazz & Neo-Soul", "Smooth acoustic warmth", jazz),
    ].filter((s): s is HomeSection => Boolean(s));
  }

  // Default: Home tab — prefer resilient InnerTube FEmusic_home parser (keeps
  // personalized mixes, covers/remixes, multi-row grids, albums & straplines intact).
  const [rawHomeRes, fallbackHomeRes] = await Promise.allSettled([
    fetchYtMusicHomeSections(yt),
    Promise.resolve([] as HomeSection[]),
  ]);

  let homeSections: HomeSection[] =
    rawHomeRes.status === "fulfilled" && rawHomeRes.value.length > 0
      ? rawHomeRes.value
      : fallbackHomeRes.status === "fulfilled"
        ? fallbackHomeRes.value
        : [];

  if (homeSections.length === 0) {
    const legacy = await yt.getHomeSections().catch(() => []);
    homeSections = legacy
      .map((sec, idx) => {
        const items = mapHomeContents(sec.contents ?? []);
        if (items.length === 0) return null;
        const allSongs = items.every((item) => item.kind === "song");
        return {
          id: `home-${idx}-${sec.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
          title: sec.title,
          layout: idx === 0 && allSongs ? "quick-picks" : "carousel",
          items,
        } satisfies HomeSection;
      })
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }

  // Only fill missing generic New Releases / Trending Charts shelves when the feed
  // didn't already return them (and avoid overwriting signed-in YT Music home feeds).
  const hasNewReleases = homeSections.some((sec) =>
    /new\s*releases/i.test(sec.title)
  );
  const hasTrending = homeSections.some((sec) =>
    /trending|charts/i.test(sec.title)
  );

  const [newAlbumsRes, trendingSongsRes] = await Promise.allSettled([
    hasNewReleases
      ? Promise.resolve([])
      : yt.searchAlbums("new music releases albums", { limit: 14 }),
    hasTrending
      ? Promise.resolve([])
      : yt.searchSongs("top global chart hits trending", { limit: 16 }),
  ]);

  const extraSections: HomeSection[] = [];

  if (newAlbumsRes.status === "fulfilled" && newAlbumsRes.value.length > 0) {
    const albumItems = newAlbumsRes.value
      .map(normalizeAlbum)
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .map((album) => ({
        kind: "album" as const,
        id: album.browseId,
        title: album.title,
        subtitle: album.year ? `${album.artist} · ${album.year}` : album.artist,
        thumbnail: album.thumbnail,
        album,
      }));
    if (albumItems.length > 0) {
      extraSections.push({
        id: "new-releases",
        title: "New releases",
        subtitle: "Fresh albums & singles",
        layout: "carousel",
        items: albumItems,
      });
    }
  }

  if (
    trendingSongsRes.status === "fulfilled" &&
    trendingSongsRes.value.length > 0
  ) {
    const chartItems = trendingSongsRes.value
      .map(normalizeSong)
      .filter((t): t is NonNullable<typeof t> => Boolean(t))
      .map((track) => ({
        kind: "song" as const,
        id: track.videoId,
        title: track.title,
        subtitle: track.artist,
        thumbnail: track.thumbnail,
        track,
      }));
    if (chartItems.length > 0) {
      extraSections.push({
        id: "trending-charts",
        title: "Trending charts",
        subtitle: "Top tracks climbing global charts",
        layout: "carousel",
        items: chartItems,
      });
    }
  }

  return [...homeSections, ...extraSections];
}

export async function GET(request: NextRequest) {
  warmStreamExtractor();
  const rawTab = request.nextUrl.searchParams.get("tab") ?? "home";
  const tab = rawTab === "new" || rawTab === "radio" ? rawTab : "home";
  const forceRefresh = request.nextUrl.searchParams.has("t");
  const cacheKey = tab;

  if (!forceRefresh) {
    const cached = HOME_SWR_CACHE.getWithStale(cacheKey);
    if (cached && cached.value.length > 0) {
      if (cached.isStale && !REVALIDATING.has(cacheKey)) {
        REVALIDATING.add(cacheKey);
        loadSections(tab)
          .then((fresh) => {
            if (fresh.length > 0) HOME_SWR_CACHE.set(cacheKey, fresh);
          })
          .catch(() => {})
          .finally(() => REVALIDATING.delete(cacheKey));
      }
      return NextResponse.json(
        { tab, sections: cached.value, cached: true, stale: cached.isStale },
        {
          headers: {
            "Cache-Control": "private, max-age=60, stale-while-revalidate=600",
          },
        }
      );
    }
  }

  try {
    const sections = await loadSections(tab);
    if (sections.length > 0) {
      HOME_SWR_CACHE.set(cacheKey, sections);
    }
    return NextResponse.json(
      { tab, sections, cached: false },
      {
        headers: {
          "Cache-Control": "private, max-age=60, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    console.error("[/api/home] error:", error);
    return NextResponse.json(
      {
        tab,
        error: "Unable to load YouTube Music home feed right now.",
      },
      { status: 502 }
    );
  }
}
