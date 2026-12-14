import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";

export interface CachedPlaylistsSyncPayload {
  authenticated: boolean;
  ytmConnected: boolean;
  playlists: PlaylistSummary[];
  personalMixes: PlaylistSummary[];
  playlistSeeds: Track[];
  partial?: boolean;
  savedAlbums: AlbumSummary[];
  subscribedArtists: ArtistSummary[];
}

export interface CachedLikedSyncPayload {
  partial?: boolean;
  authenticated: boolean;
  tracks: Track[];
}

export const PLAYLISTS_SYNC_CACHE = new TtlLruCache<
  string,
  CachedPlaylistsSyncPayload
>({
  maxEntries: 50,
  defaultTtlMs: 90 * 1000,
  staleGraceMs: 5 * 60 * 1000,
});

export const LIKED_SYNC_CACHE = new TtlLruCache<string, CachedLikedSyncPayload>({
  maxEntries: 50,
  defaultTtlMs: 90 * 1000,
  staleGraceMs: 5 * 60 * 1000,
});

export function makeSyncCacheKey(userEmail: string | null | undefined): string {
  const normalized = userEmail?.trim().toLowerCase();
  return normalized || "anon";
}

export function invalidateUserSyncCache(
  userEmail: string | null | undefined
): void {
  const key = makeSyncCacheKey(userEmail);
  PLAYLISTS_SYNC_CACHE.delete(key);
  LIKED_SYNC_CACHE.delete(key);
}
