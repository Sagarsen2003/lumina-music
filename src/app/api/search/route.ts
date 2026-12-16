import { NextRequest, NextResponse } from "next/server";
import type { SearchSuggestionsResponse } from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";
import {
  getYtMusic,
  normalizeAlbum,
  normalizeArtist,
  normalizePlaylist,
  normalizeSong,
} from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SEARCH_CACHE = new TtlLruCache<string, SearchSuggestionsResponse>({
  maxEntries: 250,
  defaultTtlMs: 5 * 60 * 1000,
});

const pending = new Map<string, Promise<SearchSuggestionsResponse>>();

async function withTimeout<T>(promise: Promise<T>, ms = 5000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Search timed out")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";

  if (!query) {
    const empty: SearchSuggestionsResponse = {
      query: "",
      suggestions: [],
      topResult: null,
      songs: [],
      videos: [],
      albums: [],
      artists: [],
      playlists: [],
    };
    return NextResponse.json(empty);
  }

  const cacheKey = query.toLowerCase();
  const cached = SEARCH_CACHE.get(cacheKey);
  if (cached) {
    return NextResponse.json(cached);
  }

  try {
    let result = pending.get(cacheKey);
    if (!result) {
      result = search(query).finally(() => pending.delete(cacheKey));
      pending.set(cacheKey, result);
    }
    const payload = await result;
    if (!payload.partial && payload.topResult) SEARCH_CACHE.set(cacheKey, payload);
    return NextResponse.json(payload);
  } catch (error) {
    console.error("[/api/search] error:", error);
    return NextResponse.json({ error: "Search failed temporarily." }, { status: 503 });
  }
}

async function search(query: string): Promise<SearchSuggestionsResponse> {
  const yt = await getYtMusic();
  const [
    suggestionsRes,
    generalRes,
    songsRes,
    videosRes,
    albumsRes,
    artistsRes,
    playlistsRes,
  ] = await Promise.allSettled([
    withTimeout(yt.getSearchSuggestions(query), 2200),
    withTimeout(yt.search(query)),
    withTimeout(yt.searchSongs(query, { limit: 16 })),
    withTimeout(yt.searchVideos(query, { limit: 12 })),
    withTimeout(yt.searchAlbums(query, { limit: 14 })),
    withTimeout(yt.searchArtists(query, { limit: 12 })),
    withTimeout(yt.searchPlaylists(query, { limit: 14 })),
  ]);

  const suggestions =
    suggestionsRes.status === "fulfilled"
      ? suggestionsRes.value.slice(0, 6)
      : [];

  const songs =
    songsRes.status === "fulfilled"
      ? songsRes.value
          .map(normalizeSong)
          .filter((s): s is NonNullable<typeof s> => Boolean(s))
      : [];

  const videos =
    videosRes.status === "fulfilled"
      ? videosRes.value
          .map(normalizeSong)
          .filter((v): v is NonNullable<typeof v> => Boolean(v))
      : [];

  const albums =
    albumsRes.status === "fulfilled"
      ? albumsRes.value
          .map(normalizeAlbum)
          .filter((a): a is NonNullable<typeof a> => Boolean(a))
      : [];

  const artists =
    artistsRes.status === "fulfilled"
      ? artistsRes.value
          .map(normalizeArtist)
          .filter((a): a is NonNullable<typeof a> => Boolean(a))
      : [];

  const playlists =
    playlistsRes.status === "fulfilled"
      ? playlistsRes.value
          .map(normalizePlaylist)
          .filter((p): p is NonNullable<typeof p> => Boolean(p))
      : [];

  let topResult: SearchSuggestionsResponse["topResult"] = null;
  if (generalRes.status === "fulfilled" && generalRes.value.length > 0) {
    const first = generalRes.value[0];
    if (first?.type === "SONG") {
      const track = normalizeSong(first);
      if (track) topResult = { kind: "song", track };
    } else if (first?.type === "VIDEO") {
      const track = normalizeSong(first);
      if (track) topResult = { kind: "video", track };
    } else if (first?.type === "ALBUM") {
      const album = normalizeAlbum(first);
      if (album) topResult = { kind: "album", album };
    } else if (first?.type === "ARTIST") {
      const artist = normalizeArtist(first);
      if (artist) topResult = { kind: "artist", artist };
    } else if (first?.type === "PLAYLIST") {
      const playlist = normalizePlaylist(first);
      if (playlist) topResult = { kind: "playlist", playlist };
    }
  }

  if (!topResult) {
    if (songs[0]) topResult = { kind: "song", track: songs[0] };
    else if (videos[0]) topResult = { kind: "video", track: videos[0] };
    else if (artists[0]) topResult = { kind: "artist", artist: artists[0] };
    else if (albums[0]) topResult = { kind: "album", album: albums[0] };
    else if (playlists[0]) topResult = { kind: "playlist", playlist: playlists[0] };
  }

  const partial = [generalRes, songsRes, videosRes, albumsRes, artistsRes, playlistsRes]
    .some(result => result.status === "rejected");
  if (partial && !topResult) throw new Error("No search results available");

  return {
    partial,
    query,
    suggestions,
    topResult,
    songs,
    videos,
    albums,
    artists,
    playlists,
  };
}
