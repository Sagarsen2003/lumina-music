import type { AlbumSummary, ArtistSummary, PlaylistSummary, Track } from "@/types/music";

export interface CollectionPayload {
  type: "album" | "playlist" | "artist";
  id: string;
  title: string;
  subtitle: string;
  year?: number | null;
  thumbnail: string;
  bannerUrl?: string;
  biography?: string;
  audience?: string;
  subscribers?: string;
  tracks: Track[];
  albums?: AlbumSummary[];
  singles?: AlbumSummary[];
  similarArtists?: ArtistSummary[];
  featuredOn?: PlaylistSummary[];
}

const COLLECTION_CACHE = new Map<
  string,
  { data: CollectionPayload; cachedAt: number }
>();
const IN_FLIGHT = new Map<string, Promise<CollectionPayload | null>>();
const TTL_MS = 5 * 60 * 1000;

export function getCollectionCacheKey(
  type: CollectionPayload["type"],
  id: string
): string {
  return `${type}:${id}`;
}

export function getCollectionApiUrl(
  type: CollectionPayload["type"],
  id: string
): string {
  if (type === "artist") {
    return `/api/artist/${encodeURIComponent(id)}`;
  }
  if (type === "album") {
    return `/api/album/${encodeURIComponent(id)}`;
  }
  return `/api/collection?type=${encodeURIComponent(type)}&id=${encodeURIComponent(id)}`;
}

export function getCachedCollection(
  type: CollectionPayload["type"],
  id: string
): CollectionPayload | null {
  const key = getCollectionCacheKey(type, id);
  const entry = COLLECTION_CACHE.get(key);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > TTL_MS) {
    COLLECTION_CACHE.delete(key);
    return null;
  }
  return entry.data;
}

async function loadCollection(type: CollectionPayload["type"], id: string) {
  const url = getCollectionApiUrl(type, id);
  if (type !== "album") {
    const response = await fetch(url);
    return response.ok ? response.json() as Promise<CollectionPayload> : null;
  }

  // Share one bounded retry across prefetch and navigation for the same album.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {signal: AbortSignal.timeout(10000)});
      if (response.ok) {
        const album = await response.json() as CollectionPayload;
        if (album.id && album.tracks?.length) return album;
      } else if (response.status < 500 && response.status !== 408) {
        return null;
      }
    } catch {
      // Network failures and interrupted JSON responses can be transient.
    }
    if (!attempt) await new Promise(resolve => setTimeout(resolve, 500));
  }
  return null;
}

export async function fetchCollectionCached(
  type: CollectionPayload["type"],
  id: string
): Promise<CollectionPayload | null> {
  const existing = getCachedCollection(type, id);
  if (existing) return existing;

  const key = getCollectionCacheKey(type, id);
  const pending = IN_FLIGHT.get(key);
  if (pending) return pending;

  const requestPromise = loadCollection(type, id)
    .then((payload) => {
      if (payload && payload.id) {
        COLLECTION_CACHE.set(key, { data: payload, cachedAt: Date.now() });
      }
      return payload;
    })
    .catch(() => null)
    .finally(() => {
      IN_FLIGHT.delete(key);
    });

  IN_FLIGHT.set(key, requestPromise);
  return requestPromise;
}

export function prefetchCollection(
  type: CollectionPayload["type"],
  id: string | null | undefined
): void {
  if (!id || typeof window === "undefined") return;
  if (getCachedCollection(type, id)) return;
  void fetchCollectionCached(type, id);
}

export function resolveArtistIdFromTrack(track: Track): {
  artistId: string;
  artistName: string;
} {
  const primary = track.artists?.find((a) => a.name);
  const artistName =
    primary?.name || (track.artist || "").split(",")[0]?.trim() || "Artist";
  const rawId = primary?.id?.trim() || "";
  const artistId =
    rawId && rawId.startsWith("UC") ? rawId : rawId || `lookup:${artistName}`;
  return { artistId, artistName };
}
