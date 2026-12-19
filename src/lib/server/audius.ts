import type { AlbumSummary, Track } from "@/types/music";
import { audioArtwork, featuredAlbums, isAudioAlbum, isAudius, type AudioResults } from "@/lib/audius";
import { formatTime } from "@/lib/collection";
import { TtlLruCache } from "./lru-cache";

interface Recording {
  id: string;
  title: string;
  duration: number;
  user?: { name: string };
  artwork?: Record<string, string>;
  album_backlink?: { playlist_name?: string; playlist_id?: number };
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  stream_conditions?: unknown;
  allowed_api_keys?: string[];
  is_available?: boolean;
  is_delete?: boolean;
  is_unlisted?: boolean;
  is_scheduled_release?: boolean;
  access?: { stream?: boolean };
}

function normalize(t: Recording): Track | null {
  const videoId = "audius:" + t?.id;
  if (!t?.id || !isAudius(videoId) || !t.title?.trim() || !t.user?.name?.trim() ||
      !Number.isFinite(t.duration) || t.duration <= 0 || !t.is_streamable ||
      !t.is_available || !t.access?.stream || t.is_stream_gated || t.stream_conditions ||
      t.allowed_api_keys?.length || t.is_delete || t.is_unlisted || t.is_scheduled_release) return null;
  const release = t.album_backlink;
  const id = "audius-album:" + release?.playlist_id;
  const art = t.artwork?.["480x480"] || t.artwork?.["1000x1000"] || "";
  const cid = art.match(/\/content\/([A-Za-z0-9]{20,100})\//)?.[1];
  const durationSeconds = Math.round(t.duration);
  return {
    videoId, title: t.title.trim(), artist: t.user.name.trim(), source: "audius",
    album: release?.playlist_name && isAudioAlbum(id) ? { id, name: release.playlist_name } : null,
    durationSeconds, durationLabel: formatTime(durationSeconds),
    thumbnail: cid ? audioArtwork(cid) : "/lumina-logo.png",
  };
}

const cache = new TtlLruCache<string, Track[]>({maxEntries: 160, defaultTtlMs: 300_000});
const requests = new Map<string, Promise<Track[]>>();

async function recordings(path: string, params: Record<string, string>) {
  const key = path + "?" + new URLSearchParams({...params, app_name: "LuminaMusic"});
  const cached = cache.get(key);
  if (cached) return cached;
  const pending = requests.get(key);
  if (pending) return pending;
  const request = (async () => {
    const result = await fetch("https://api.audius.co/v1/" + key, {
      signal: AbortSignal.timeout(10000), cache: "no-store", redirect: "error",
    });
    if (!result.ok) throw new Error("Audius status " + result.status);
    const {data} = await result.json() as {data: Recording[]};
    const tracks = data.map(normalize).filter((t): t is Track => t !== null);
    const unique = Array.from(new Map(tracks.map(t => [t.videoId, t])).values());
    if (unique.length) cache.set(key, unique);
    return unique;
  })().finally(() => requests.delete(key));
  requests.set(key, request);
  return request;
}

export async function audioCatalog(q: string, genre: string): Promise<AudioResults> {
  const tracks = q ? await recordings("tracks/search", {query: q, limit: "48"})
    : await recordings("tracks/trending", {limit: "48", ...(genre === "All" ? {} : {genre})});
  const albums = new Map<string, AlbumSummary>();
  if (genre === "All") {
    for (const album of featuredAlbums) {
      if ((album.artist + " " + album.title).toLowerCase().includes(q.toLowerCase())) {
        albums.set(album.browseId, album);
      }
    }
  }
  for (const t of tracks) {
    if (t.album?.id && !albums.has(t.album.id)) {
      albums.set(t.album.id, {browseId: t.album.id, title: t.album.name, artist: t.artist, thumbnail: t.thumbnail});
    }
  }
  return {tracks, albums: [...albums.values()].slice(0, 16)};
}

export async function audioAlbum(id: string) {
  if (!isAudioAlbum(id)) return null;
  const items = await recordings("playlists/" + id.slice(13) + "/tracks", {});
  const tracks = items.filter(track => track.album?.id === id);
  const first = tracks[0];
  if (!first) return null;
  const featured = featuredAlbums.find(album => album.browseId === id);
  return {
    type: "album", id, title: first.album!.name, subtitle: featured?.artist ?? first.artist,
    thumbnail: first.thumbnail, tracks,
  };
}
