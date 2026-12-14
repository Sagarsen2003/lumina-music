"use client";

import { isNativeTrack } from "@/lib/collection";
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import { signOut, useSession } from "next-auth/react";
import type {
  AlbumSummary,
  ArtistSummary,
  LibraryExportPayload,
  PlaylistSummary,
  Track,
  UserPlaylist,
} from "@/types/music";
import { setLiveHistoryScopeKey } from "@/lib/live-history";

export interface AccountUserProfile {
  name: string | null;
  email: string | null;
  image: string | null;
}

const LEGACY_V1_KEY = "liquid-glass-music:library:v1";
const STORAGE_PREFIX = "liquid-glass-music:library:v2:";

interface StoredLibraryState {
  likedSongs: Track[];
  playlists: UserPlaylist[];
  recentlyPlayed: Track[];
}

const DEFAULT_STATE: StoredLibraryState = {
  likedSongs: [],
  playlists: [
    {
      id: "late-night-glass",
      name: "Late Night Glass",
      description: "Spatial ambient, synthwave, and midnight grooves.",
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
      tracks: [],
    },
  ],
  recentlyPlayed: [],
};

interface SyncState {
  syncedPlaylists: PlaylistSummary[];
  syncedLikedSongs: Track[];
  personalMixes: PlaylistSummary[];
  listenAgain: Track[];
  savedAlbums: AlbumSummary[];
  subscribedArtists: ArtistSummary[];
  ytmConnected: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
}

const DEFAULT_SYNC_STATE: SyncState = {
  syncedPlaylists: [],
  syncedLikedSongs: [],
  personalMixes: [],
  listenAgain: [],
  savedAlbums: [],
  subscribedArtists: [],
  ytmConnected: false,
  isSyncing: false,
  lastSyncedAt: null,
};

interface LibraryContextValue {
  likedSongs: Track[];
  playlists: UserPlaylist[];
  recentlyPlayed: Track[];
  mergedRecentlyPlayed: Track[];
  syncedPlaylists: PlaylistSummary[];
  syncedLikedSongs: Track[];
  personalMixes: PlaylistSummary[];
  listenAgain: Track[];
  savedAlbums: AlbumSummary[];
  subscribedArtists: ArtistSummary[];
  ytmConnected: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  isAuthenticated: boolean;
  userEmail: string | null;
  userProfile: AccountUserProfile | null;
  authLoading: boolean;
  isHydrated: boolean;
  isLiked: (videoId: string) => boolean;
  toggleLike: (track: Track) => void;
  recordPlay: (track: Track) => void;
  clearRecentlyPlayed: () => void;
  createPlaylist: (
    name: string,
    description?: string,
    initialTrack?: Track
  ) => UserPlaylist;
  renamePlaylist: (
    playlistId: string,
    name: string,
    description?: string
  ) => void;
  deletePlaylist: (playlistId: string) => void;
  addToPlaylist: (playlistId: string, track: Track) => void;
  addToSyncedPlaylist: (playlistId: string, track: Track) => Promise<boolean>;
  removeFromPlaylist: (playlistId: string, videoId: string) => void;
  reorderPlaylistTrack: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
  isSubscribedArtist: (artistId: string) => boolean;
  toggleSubscribeArtist: (
    artist: ArtistSummary,
    currentSubscriptionId?: string | null
  ) => Promise<{
    ok: boolean;
    subscribed: boolean;
    subscriptionId: string | null;
    requiresAuth?: boolean;
  }>;
  refreshSync: () => Promise<void>;
  signOutAccount: () => Promise<void>;
  exportLibrary: () => LibraryExportPayload;
  downloadLibraryExport: () => void;
  importLibrary: (
    rawJson: string,
    mode?: "merge" | "replace"
  ) => { addedSongs: number; addedPlaylists: number };
}

const LibraryContext = createContext<LibraryContextValue | null>(null);

function isValidTrack(value: unknown): value is Track {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.videoId === "string" &&
    candidate.videoId.length > 0 &&
    typeof candidate.title === "string" &&
    typeof candidate.artist === "string"
  );
}

function sanitizeTrack(track: Track): Track {
  return {
    videoId: track.videoId,
    title: track.title,
    artist: track.artist || "Unknown Artist",
    artists: track.artists,
    album: track.album ?? null,
    durationSeconds: Number.isFinite(track.durationSeconds)
      ? track.durationSeconds
      : 0,
    durationLabel: track.durationLabel || "0:00",
    thumbnail: track.thumbnail || "",
    thumbnailHigh: track.thumbnailHigh,
    explicit: track.explicit,
    year: track.year ?? null,
    source: track.source,
  };
}

function parseStoredLibrary(raw: string | null): StoredLibraryState {
  if (!raw) return DEFAULT_STATE;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredLibraryState>;
    return {
      likedSongs: Array.isArray(parsed.likedSongs)
        ? parsed.likedSongs.filter(isValidTrack).map(sanitizeTrack)
        : [],
      playlists: Array.isArray(parsed.playlists)
        ? parsed.playlists.filter(
            (pl): pl is UserPlaylist =>
              Boolean(pl) &&
              typeof pl.id === "string" &&
              typeof pl.name === "string" &&
              Array.isArray(pl.tracks)
          )
        : DEFAULT_STATE.playlists,
      recentlyPlayed: Array.isArray(parsed.recentlyPlayed)
        ? parsed.recentlyPlayed.filter(isValidTrack).map(sanitizeTrack).slice(0, 25)
        : [],
    };
  } catch {
    return DEFAULT_STATE;
  }
}

const storeListeners = new Set<() => void>();
const snapshotCache = new Map<
  string,
  { raw: string | null; value: StoredLibraryState }
>();

function getStorageKey(scopeKey: string): string {
  return `${STORAGE_PREFIX}${scopeKey}`;
}

function readRawWithLegacyMigration(scopeKey: string): string | null {
  const key = getStorageKey(scopeKey);
  let raw = window.localStorage.getItem(key);
  if (!raw && scopeKey === "guest") {
    const legacy = window.localStorage.getItem(LEGACY_V1_KEY);
    if (legacy) {
      window.localStorage.setItem(key, legacy);
      raw = legacy;
    }
  }
  return raw;
}

function getScopedSnapshot(scopeKey: string): StoredLibraryState {
  try {
    const raw = readRawWithLegacyMigration(scopeKey);
    const existing = snapshotCache.get(scopeKey);
    if (existing && existing.raw === raw) {
      return existing.value;
    }
    const parsed = parseStoredLibrary(raw);
    snapshotCache.set(scopeKey, { raw, value: parsed });
    return parsed;
  } catch {
    return DEFAULT_STATE;
  }
}

function getServerSnapshot(): StoredLibraryState {
  return DEFAULT_STATE;
}

function subscribeLibraryStore(listener: () => void): () => void {
  storeListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith(STORAGE_PREFIX)) {
      snapshotCache.clear();
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    storeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function updateScopedLibraryStore(
  scopeKey: string,
  updater: (prev: StoredLibraryState) => StoredLibraryState
) {
  const next = updater(getScopedSnapshot(scopeKey));
  const serialized = JSON.stringify(next);
  snapshotCache.set(scopeKey, { raw: serialized, value: next });
  try {
    window.localStorage.setItem(getStorageKey(scopeKey), serialized);
  } catch {
    // Ignore quota errors cleanly
  }
  for (const listener of storeListeners) {
    listener();
  }
}

const emptySubscribe = () => () => {};

const SYNC_STORAGE_PREFIX = "liquid-glass-music:sync-v1:";
const syncListeners = new Set<() => void>();
const syncSnapshotCache = new Map<
  string,
  { raw: string | null; value: SyncState }
>();

function getSyncStorageKey(scopeKey: string): string {
  return `${SYNC_STORAGE_PREFIX}${scopeKey}`;
}

function getScopedSyncSnapshot(scopeKey: string): SyncState {
  try {
    const raw = window.localStorage.getItem(getSyncStorageKey(scopeKey));
    const existing = syncSnapshotCache.get(scopeKey);
    if (existing && existing.raw === raw) {
      return existing.value;
    }
    if (!raw) {
      syncSnapshotCache.set(scopeKey, { raw, value: DEFAULT_SYNC_STATE });
      return DEFAULT_SYNC_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<SyncState>;
    const normalized: SyncState = {
      syncedPlaylists: Array.isArray(parsed.syncedPlaylists)
        ? parsed.syncedPlaylists
        : [],
      syncedLikedSongs: Array.isArray(parsed.syncedLikedSongs)
        ? parsed.syncedLikedSongs.filter(isValidTrack)
        : [],
      personalMixes: Array.isArray(parsed.personalMixes)
        ? parsed.personalMixes
        : [],
      listenAgain: Array.isArray(parsed.listenAgain)
        ? parsed.listenAgain.filter(isValidTrack)
        : [],
      savedAlbums: Array.isArray(parsed.savedAlbums) ? parsed.savedAlbums : [],
      subscribedArtists: Array.isArray(parsed.subscribedArtists)
        ? parsed.subscribedArtists
        : [],
      ytmConnected: Boolean(parsed.ytmConnected),
      isSyncing: false,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === "number" ? parsed.lastSyncedAt : null,
    };
    syncSnapshotCache.set(scopeKey, { raw, value: normalized });
    return normalized;
  } catch {
    return DEFAULT_SYNC_STATE;
  }
}

function getServerSyncSnapshot(): SyncState {
  return DEFAULT_SYNC_STATE;
}

function subscribeSyncStore(listener: () => void): () => void {
  syncListeners.add(listener);
  return () => {
    syncListeners.delete(listener);
  };
}

function writeScopedSyncStore(scopeKey: string, value: SyncState) {
  const persistable: SyncState = { ...value, isSyncing: false };
  const serialized = JSON.stringify(persistable);
  syncSnapshotCache.set(scopeKey, { raw: serialized, value: persistable });
  try {
    window.localStorage.setItem(getSyncStorageKey(scopeKey), serialized);
  } catch {
    // Ignore storage quota errors
  }
  for (const listener of syncListeners) {
    listener();
  }
}

export function LibraryProvider({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();

  const userProfile = useMemo<AccountUserProfile | null>(() => {
    if (!session?.user) return null;
    return {
      name: session.user.name ?? null,
      email: session.user.email ?? null,
      image: session.user.image ?? null,
    };
  }, [session?.user]);

  const userEmail = userProfile?.email ?? userProfile?.name ?? null;
  const scopeKey = userEmail ? userEmail.toLowerCase() : "guest";
  const authLoading = status === "loading";

  useEffect(() => {
    setLiveHistoryScopeKey(scopeKey);
  }, [scopeKey]);

  const state = useSyncExternalStore(
    subscribeLibraryStore,
    useCallback(() => getScopedSnapshot(scopeKey), [scopeKey]),
    getServerSnapshot
  );

  const isHydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const cachedSyncState = useSyncExternalStore(
    subscribeSyncStore,
    useCallback(() => getScopedSyncSnapshot(scopeKey), [scopeKey]),
    getServerSyncSnapshot
  );

  // Profile-only sessions have a userProfile but no YouTube API access.
  const isAuthenticated =
    Boolean(session?.user) &&
    session?.hasAccessToken === true &&
    !session?.error;
  const hasUserSession = Boolean(session?.user);

  const [isSyncing, setIsSyncing] = useState(false);

  const syncState = useMemo<SyncState>(
    () => ({
      ...(isAuthenticated ? cachedSyncState : DEFAULT_SYNC_STATE),
      isSyncing,
    }),
    [cachedSyncState, isSyncing, isAuthenticated]
  );

  const setSyncState = useCallback(
    (updater: SyncState | ((prev: SyncState) => SyncState)) => {
      const prev = getScopedSyncSnapshot(scopeKey);
      const next =
        typeof updater === "function" ? updater(prev) : updater;
      writeScopedSyncStore(scopeKey, next);
    },
    [scopeKey]
  );

  const fetchAndApplySyncForScope = useCallback(
    async (
      forceFresh: boolean,
      targetScope: string,
      assumeAuth = isAuthenticated
    ) => {
      if (!assumeAuth) return DEFAULT_SYNC_STATE;
      const qs = forceFresh ? "?fresh=1" : "";
      const prev = getScopedSyncSnapshot(targetScope);
      const shouldFetchLikedInitially = assumeAuth || prev.ytmConnected;

      const [playlistsRes, likedRes] = await Promise.allSettled([
        fetch(`/api/sync/playlists${qs}`, { cache: "no-store" }),
        shouldFetchLikedInitially
          ? fetch(`/api/sync/liked${qs}`, { cache: "no-store" })
          : Promise.resolve(null),
      ]);

      let nextPlaylists = prev.syncedPlaylists;
      let nextMixes = prev.personalMixes;
      let nextListenAgain = prev.listenAgain;
      let nextAlbums = prev.savedAlbums;
      let nextArtists = prev.subscribedArtists;
      let ytmConnected = prev.ytmConnected;

      if (playlistsRes.status === "fulfilled" && playlistsRes.value.ok) {
        const data = (await playlistsRes.value.json()) as {
          authenticated?: boolean;
          authError?: string | null;
          playlists?: PlaylistSummary[];
          personalMixes?: PlaylistSummary[];
          listenAgain?: Track[];
          savedAlbums?: AlbumSummary[];
          subscribedArtists?: ArtistSummary[];
          ytmConnected?: boolean;
        };
        const shouldPreserveExistingOnAuthDrop =
          hasUserSession && !data.authenticated && Boolean(data.authError);
        if (!shouldPreserveExistingOnAuthDrop) {
          nextPlaylists = data.playlists ?? [];
          nextMixes = data.personalMixes ?? [];
          nextListenAgain = data.listenAgain ?? [];
          nextAlbums = data.savedAlbums ?? [];
          nextArtists = data.subscribedArtists ?? [];
          ytmConnected = Boolean(data.ytmConnected);
        }
      }

      let nextLiked =
        assumeAuth || ytmConnected ? prev.syncedLikedSongs : [];
      if (
        likedRes.status === "fulfilled" &&
        likedRes.value &&
        likedRes.value.ok
      ) {
        const likedData = (await likedRes.value.json()) as { tracks?: Track[] };
        nextLiked = likedData.tracks ?? [];
      } else if (!shouldFetchLikedInitially && ytmConnected) {
        const fallbackLiked = await fetch(`/api/sync/liked${qs}`, {
          cache: "no-store",
        }).catch(() => null);
        if (fallbackLiked?.ok) {
          const likedData = (await fallbackLiked.json()) as { tracks?: Track[] };
          nextLiked = likedData.tracks ?? [];
        }
      }

      return {
        syncedPlaylists: nextPlaylists,
        syncedLikedSongs: nextLiked,
        personalMixes: nextMixes,
        listenAgain: nextListenAgain,
        savedAlbums: nextAlbums,
        subscribedArtists: nextArtists,
        ytmConnected,
        isSyncing: false,
        lastSyncedAt: Date.now(),
      } satisfies SyncState;
    },
    [hasUserSession, isAuthenticated]
  );

  const refreshSync = useCallback(async () => {
    setIsSyncing(true);
    try {
      const next = await fetchAndApplySyncForScope(true, scopeKey);
      writeScopedSyncStore(scopeKey, next);
    } finally {
      setIsSyncing(false);
    }
  }, [fetchAndApplySyncForScope, scopeKey]);

  const signOutAccount = useCallback(async () => {
    setIsSyncing(true);
    try {
      writeScopedSyncStore(scopeKey, DEFAULT_SYNC_STATE);
      if (scopeKey !== "guest") {
        writeScopedSyncStore("guest", DEFAULT_SYNC_STATE);
      }
      if (session?.user) {
        await signOut({ redirect: false }).catch(() => {});
      }
      window.dispatchEvent(new Event("ytm-bridge-disconnected"));
    } finally {
      setIsSyncing(false);
    }
  }, [scopeKey, session?.user]);

  // Automatically sync in background when session settles (cached playlists render at 0ms)
  useEffect(() => {
    if (status === "loading" || !isAuthenticated) return;
    let cancelled = false;

    fetchAndApplySyncForScope(false, scopeKey)
      .then((next) => {
        if (!cancelled) {
          writeScopedSyncStore(scopeKey, next);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [status, isAuthenticated, userEmail, fetchAndApplySyncForScope, scopeKey]);

  const effectiveLikedSongs = useMemo(() => {
    if (syncState.syncedLikedSongs.length === 0) {
      return state.likedSongs;
    }
    const seen = new Set(syncState.syncedLikedSongs.map((t) => t.videoId));
    return [
      ...syncState.syncedLikedSongs,
      ...state.likedSongs.filter((t) => !seen.has(t.videoId)),
    ];
  }, [state.likedSongs, syncState.syncedLikedSongs]);

  const likedIds = useMemo(
    () => new Set(effectiveLikedSongs.map((t) => t.videoId)),
    [effectiveLikedSongs]
  );

  const isLiked = useCallback(
    (videoId: string) => likedIds.has(videoId),
    [likedIds]
  );

  const toggleLike = useCallback(
    (track: Track) => {
      const clean = sanitizeTrack(track);
      const currentlyLiked = likedIds.has(clean.videoId);

      updateScopedLibraryStore(scopeKey, (prev) => {
        const exists = prev.likedSongs.some((t) => t.videoId === clean.videoId);
        return {
          ...prev,
          likedSongs: currentlyLiked
            ? prev.likedSongs.filter((t) => t.videoId !== clean.videoId)
            : exists
              ? prev.likedSongs
              : [clean, ...prev.likedSongs],
        };
      });

      if (isAuthenticated && !isNativeTrack(clean.videoId)) {
        setSyncState((prev) => ({
          ...prev,
          syncedLikedSongs: currentlyLiked
            ? prev.syncedLikedSongs.filter((t) => t.videoId !== clean.videoId)
            : [
                clean,
                ...prev.syncedLikedSongs.filter(
                  (t) => t.videoId !== clean.videoId
                ),
              ],
        }));

        fetch("/api/sync/mutate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: currentlyLiked ? "unlike" : "like",
            videoId: clean.videoId,
          }),
        }).catch(() => {});
      }
    },
    [isAuthenticated, likedIds, scopeKey, setSyncState]
  );

  const recordPlay = useCallback(
    (track: Track) => {
      const clean = sanitizeTrack(track);
      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        recentlyPlayed: [
          clean,
          ...prev.recentlyPlayed.filter((t) => t.videoId !== clean.videoId),
        ].slice(0, 25),
      }));
    },
    [scopeKey]
  );

  const clearRecentlyPlayed = useCallback(() => {
    updateScopedLibraryStore(scopeKey, (prev) => ({
      ...prev,
      recentlyPlayed: [],
    }));
  }, [scopeKey]);

  // Merge user-scoped Recently Played with YouTube Music Listen Again when connected
  const mergedRecentlyPlayed = useMemo(() => {
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const track of [...state.recentlyPlayed, ...syncState.listenAgain]) {
      if (!track?.videoId) continue;
      if (!seen.has(track.videoId)) {
        seen.add(track.videoId);
        combined.push(track);
      }
      if (combined.length >= 25) break;
    }
    return combined;
  }, [state.recentlyPlayed, syncState.listenAgain]);

  const createPlaylist = useCallback(
    (name: string, description = "", initialTrack?: Track): UserPlaylist => {
      const now = Date.now();
      const id =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `pl-${now}-${Math.random().toString(36).slice(2, 8)}`;

      const created: UserPlaylist = {
        id,
        name: name.trim() || "Untitled Playlist",
        description: description.trim(),
        createdAt: now,
        updatedAt: now,
        tracks: initialTrack ? [sanitizeTrack(initialTrack)] : [],
      };

      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        playlists: [created, ...prev.playlists],
      }));

      if (isAuthenticated) {
        fetch("/api/sync/mutate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "createPlaylist",
            title: created.name,
            description: created.description,
          }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data: { playlist?: PlaylistSummary | null } | null) => {
            if (data?.playlist) {
              setSyncState((prev) => ({
                ...prev,
                syncedPlaylists: [data.playlist!, ...prev.syncedPlaylists],
              }));
            }
          })
          .catch(() => {});
      }

      return created;
    },
    [isAuthenticated, scopeKey, setSyncState]
  );

  const renamePlaylist = useCallback(
    (playlistId: string, name: string, description?: string) => {
      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                name: name.trim() || pl.name,
                description:
                  description !== undefined
                    ? description.trim()
                    : pl.description,
                updatedAt: Date.now(),
              }
            : pl
        ),
      }));
    },
    [scopeKey]
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        playlists: prev.playlists.filter((pl) => pl.id !== playlistId),
      }));
    },
    [scopeKey]
  );

  const addToPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      const clean = sanitizeTrack(track);
      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.tracks.some((t) => t.videoId === clean.videoId)) return pl;
          return {
            ...pl,
            updatedAt: Date.now(),
            tracks: [...pl.tracks, clean],
          };
        }),
      }));
    },
    [scopeKey]
  );

  const addToSyncedPlaylist = useCallback(
    async (playlistId: string, track: Track): Promise<boolean> => {
      if (!isAuthenticated || isNativeTrack(track.videoId)) return false;
      try {
        const res = await fetch("/api/sync/mutate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "addToPlaylist",
            playlistId,
            videoId: track.videoId,
          }),
        });
        if (res.ok) {
          setSyncState((prev) => ({
            ...prev,
            syncedPlaylists: prev.syncedPlaylists.map((pl) =>
              pl.playlistId === playlistId
                ? { ...pl, trackCount: (pl.trackCount ?? 0) + 1 }
                : pl
            ),
          }));
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [isAuthenticated, setSyncState]
  );

  const removeFromPlaylist = useCallback(
    (playlistId: string, videoId: string) => {
      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) =>
          pl.id === playlistId
            ? {
                ...pl,
                updatedAt: Date.now(),
                tracks: pl.tracks.filter((t) => t.videoId !== videoId),
              }
            : pl
        ),
      }));
    },
    [scopeKey]
  );

  const reorderPlaylistTrack = useCallback(
    (playlistId: string, fromIndex: number, toIndex: number) => {
      updateScopedLibraryStore(scopeKey, (prev) => ({
        ...prev,
        playlists: prev.playlists.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (
            fromIndex < 0 ||
            toIndex < 0 ||
            fromIndex >= pl.tracks.length ||
            toIndex >= pl.tracks.length ||
            fromIndex === toIndex
          ) {
            return pl;
          }
          const copy = [...pl.tracks];
          const [moved] = copy.splice(fromIndex, 1);
          copy.splice(toIndex, 0, moved);
          return {
            ...pl,
            updatedAt: Date.now(),
            tracks: copy,
          };
        }),
      }));
    },
    [scopeKey]
  );

  const isSubscribedArtist = useCallback(
    (artistId: string) =>
      syncState.subscribedArtists.some((a) => a.browseId === artistId),
    [syncState.subscribedArtists]
  );

  const toggleSubscribeArtist = useCallback(
    async (
      artist: ArtistSummary,
      currentSubscriptionId?: string | null
    ): Promise<{
      ok: boolean;
      subscribed: boolean;
      subscriptionId: string | null;
      requiresAuth?: boolean;
    }> => {
      if (!isAuthenticated) {
        return {
          ok: false,
          subscribed: false,
          subscriptionId: null,
          requiresAuth: true,
        };
      }

      const prevArtists = getScopedSyncSnapshot(scopeKey).subscribedArtists;
      const wasSubscribed =
        Boolean(currentSubscriptionId) ||
        prevArtists.some((a) => a.browseId === artist.browseId);

      // Optimistic update
      setSyncState((prev) => ({
        ...prev,
        subscribedArtists: wasSubscribed
          ? prev.subscribedArtists.filter((a) => a.browseId !== artist.browseId)
          : [
              artist,
              ...prev.subscribedArtists.filter(
                (a) => a.browseId !== artist.browseId
              ),
            ],
      }));

      try {
        const res = wasSubscribed
          ? await fetch(
              `/api/sync/subscribe?channelId=${encodeURIComponent(
                artist.browseId
              )}${
                currentSubscriptionId
                  ? `&subscriptionId=${encodeURIComponent(
                      currentSubscriptionId
                    )}`
                  : ""
              }`,
              { method: "DELETE" }
            )
          : await fetch("/api/sync/subscribe", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ channelId: artist.browseId }),
            });

        const data = (await res.json()) as {
          ok?: boolean;
          subscribed?: boolean;
          subscriptionId?: string | null;
          readonlyScope?: boolean;
        };

        if (res.status === 403 && data.readonlyScope) {
          return {
            ok: true,
            subscribed: !wasSubscribed,
            subscriptionId: currentSubscriptionId ?? null,
          };
        }

        if (!res.ok || !data.ok) {
          throw new Error("Subscription request failed");
        }

        return {
          ok: true,
          subscribed: Boolean(data.subscribed),
          subscriptionId: data.subscriptionId ?? null,
        };
      } catch {
        // Rollback optimistic update on failure
        setSyncState((prev) => ({
          ...prev,
          subscribedArtists: prevArtists,
        }));
        return {
          ok: false,
          subscribed: wasSubscribed,
          subscriptionId: currentSubscriptionId ?? null,
        };
      }
    },
    [isAuthenticated, scopeKey, setSyncState]
  );

  const exportLibrary = useCallback((): LibraryExportPayload => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      likedSongs: effectiveLikedSongs,
      playlists: state.playlists,
      recentlyPlayed: state.recentlyPlayed,
    };
  }, [effectiveLikedSongs, state.playlists, state.recentlyPlayed]);

  const downloadLibraryExport = useCallback(() => {
    const payload = exportLibrary();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `liquid-glass-library-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [exportLibrary]);

  const importLibrary = useCallback(
    (rawJson: string, mode: "merge" | "replace" = "merge") => {
      const parsed = JSON.parse(rawJson) as Partial<LibraryExportPayload>;
      if (!parsed || typeof parsed !== "object") {
        throw new Error("Invalid library JSON file.");
      }

      const incomingSongs = Array.isArray(parsed.likedSongs)
        ? parsed.likedSongs.filter(isValidTrack).map(sanitizeTrack)
        : [];
      const incomingPlaylists = Array.isArray(parsed.playlists)
        ? parsed.playlists
            .filter(
              (pl): pl is UserPlaylist =>
                Boolean(pl) &&
                typeof pl.name === "string" &&
                Array.isArray(pl.tracks)
            )
            .map((pl) => ({
              id:
                typeof pl.id === "string" && pl.id
                  ? pl.id
                  : `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: pl.name.trim() || "Imported Playlist",
              description: pl.description ?? "",
              createdAt:
                typeof pl.createdAt === "number" ? pl.createdAt : Date.now(),
              updatedAt: Date.now(),
              tracks: pl.tracks.filter(isValidTrack).map(sanitizeTrack),
            }))
        : [];
      const incomingRecent = Array.isArray(parsed.recentlyPlayed)
        ? parsed.recentlyPlayed.filter(isValidTrack).map(sanitizeTrack)
        : [];

      let addedSongs = 0;
      let addedPlaylists = 0;

      updateScopedLibraryStore(scopeKey, (prev) => {
        if (mode === "replace") {
          addedSongs = incomingSongs.length;
          addedPlaylists = incomingPlaylists.length;
          return {
            likedSongs: incomingSongs,
            playlists: incomingPlaylists,
            recentlyPlayed: incomingRecent.slice(0, 25),
          };
        }

        const existingSongIds = new Set(prev.likedSongs.map((s) => s.videoId));
        const newSongs = incomingSongs.filter(
          (s) => !existingSongIds.has(s.videoId)
        );
        addedSongs = newSongs.length;

        const existingPlaylistIds = new Set(prev.playlists.map((p) => p.id));
        const newPlaylists = incomingPlaylists.filter(
          (p) => !existingPlaylistIds.has(p.id)
        );
        addedPlaylists = newPlaylists.length;

        const existingRecentIds = new Set(
          prev.recentlyPlayed.map((r) => r.videoId)
        );
        const newRecent = incomingRecent.filter(
          (r) => !existingRecentIds.has(r.videoId)
        );

        return {
          likedSongs: [...newSongs, ...prev.likedSongs],
          playlists: [...prev.playlists, ...newPlaylists],
          recentlyPlayed: [...prev.recentlyPlayed, ...newRecent].slice(0, 25),
        };
      });

      return { addedSongs, addedPlaylists };
    },
    [scopeKey]
  );

  const value = useMemo<LibraryContextValue>(
    () => ({
      likedSongs: effectiveLikedSongs,
      playlists: state.playlists,
      recentlyPlayed: state.recentlyPlayed,
      mergedRecentlyPlayed,
      syncedPlaylists: syncState.syncedPlaylists,
      syncedLikedSongs: syncState.syncedLikedSongs,
      personalMixes: syncState.personalMixes,
      listenAgain: syncState.listenAgain,
      savedAlbums: syncState.savedAlbums,
      subscribedArtists: syncState.subscribedArtists,
      ytmConnected: syncState.ytmConnected,
      isSyncing: syncState.isSyncing,
      lastSyncedAt: syncState.lastSyncedAt,
      isAuthenticated,
      userEmail,
      userProfile,
      authLoading,
      isHydrated,
      isLiked,
      toggleLike,
      recordPlay,
      clearRecentlyPlayed,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addToPlaylist,
      addToSyncedPlaylist,
      removeFromPlaylist,
      reorderPlaylistTrack,
      isSubscribedArtist,
      toggleSubscribeArtist,
      refreshSync,
      signOutAccount,
      exportLibrary,
      downloadLibraryExport,
      importLibrary,
    }),
    [
      effectiveLikedSongs,
      state.playlists,
      state.recentlyPlayed,
      mergedRecentlyPlayed,
      syncState,
      isAuthenticated,
      userEmail,
      userProfile,
      authLoading,
      isHydrated,
      isLiked,
      toggleLike,
      recordPlay,
      clearRecentlyPlayed,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addToPlaylist,
      addToSyncedPlaylist,
      removeFromPlaylist,
      reorderPlaylistTrack,
      isSubscribedArtist,
      toggleSubscribeArtist,
      refreshSync,
      signOutAccount,
      exportLibrary,
      downloadLibraryExport,
      importLibrary,
    ]
  );

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  );
}

export function useLibrary(): LibraryContextValue {
  const ctx = useContext(LibraryContext);
  if (!ctx) {
    throw new Error("useLibrary must be used within a LibraryProvider");
  }
  return ctx;
}
