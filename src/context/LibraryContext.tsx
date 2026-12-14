"use client";

import type { CachedPlaylistsSyncPayload, CachedLikedSyncPayload } from "@/lib/server/sync-cache";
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
  hiddenLikes?: string[];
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
  playlistSeeds: Track[];
  savedAlbums: AlbumSummary[];
  subscribedArtists: ArtistSummary[];
  ytmConnected: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  syncIncomplete?: boolean;
}

const DEFAULT_SYNC_STATE: SyncState = {
  syncedPlaylists: [],
  syncedLikedSongs: [],
  personalMixes: [],
  playlistSeeds: [],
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
  playlistSeeds: Track[];
  savedAlbums: AlbumSummary[];
  subscribedArtists: ArtistSummary[];
  ytmConnected: boolean;
  isSyncing: boolean;
  lastSyncedAt: number | null;
  syncIncomplete?: boolean;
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
  removeFromPlaylist: (playlistId: string, videoId: string) => void;
  reorderPlaylistTrack: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
  isSubscribedArtist: (artistId: string) => boolean;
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
      hiddenLikes: Array.isArray(parsed.hiddenLikes) ? parsed.hiddenLikes.filter(id => typeof id === "string") : [],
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
      playlistSeeds: Array.isArray(parsed.playlistSeeds)
        ? parsed.playlistSeeds.filter(isValidTrack)
        : [],
      savedAlbums: Array.isArray(parsed.savedAlbums) ? parsed.savedAlbums : [],
      subscribedArtists: Array.isArray(parsed.subscribedArtists)
        ? parsed.subscribedArtists
        : [],
      ytmConnected: Boolean(parsed.ytmConnected),
      isSyncing: false,
      syncIncomplete: Boolean(parsed.syncIncomplete),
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

  const [isSyncing, setIsSyncing] = useState(false);

  const syncState = useMemo<SyncState>(
    () => ({
      ...(isAuthenticated ? cachedSyncState : DEFAULT_SYNC_STATE),
      isSyncing,
    }),
    [cachedSyncState, isSyncing, isAuthenticated]
  );

  const fetchAndApplySyncForScope = useCallback(
    async (
      forceFresh: boolean,
      targetScope: string
    ) => {
      if (!isAuthenticated) return DEFAULT_SYNC_STATE;
      const qs = forceFresh ? "?fresh=1" : "";
      const prev = getScopedSyncSnapshot(targetScope);
      const [library, likes]: [(CachedPlaylistsSyncPayload & { authError?: string }) | null, CachedLikedSyncPayload | null] = await Promise.all([
        fetch(`/api/sync/playlists${qs}`, { cache: "no-store" })
          .then(res => res.ok ? res.json() : null).catch(() => null),
        fetch(`/api/sync/liked${qs}`, { cache: "no-store" })
          .then(res => res.ok ? res.json() : null).catch(() => null),
      ]);
      const libraryOk = library?.authenticated && !library.partial && !library.authError;
      const likesOk = likes?.authenticated && !likes.partial;
      const complete = libraryOk && likesOk;
      // A failed API call must not erase the last successful library snapshot.
      return {
        ...prev,
        syncedPlaylists: libraryOk ? library.playlists ?? [] : prev.syncedPlaylists,
        syncedLikedSongs: likesOk ? likes.tracks ?? [] : prev.syncedLikedSongs,
        playlistSeeds: libraryOk ? library.playlistSeeds ?? [] : prev.playlistSeeds,
        subscribedArtists: libraryOk ? library.subscribedArtists ?? [] : prev.subscribedArtists,
        personalMixes: libraryOk ? library.personalMixes ?? [] : prev.personalMixes,
        savedAlbums: libraryOk ? library.savedAlbums ?? [] : prev.savedAlbums,
        syncIncomplete: !complete,
        isSyncing: false,
        lastSyncedAt: complete ? Date.now() : prev.lastSyncedAt,
      } satisfies SyncState;
    },
    [isAuthenticated]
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
    const hidden = new Set(state.hiddenLikes);
    const seen = new Set(syncState.syncedLikedSongs.map((t) => t.videoId));
    return [
      ...syncState.syncedLikedSongs.filter(t => !hidden.has(t.videoId)),
      ...state.likedSongs.filter((t) => !seen.has(t.videoId)),
    ];
  }, [state.likedSongs, state.hiddenLikes, syncState.syncedLikedSongs]);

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
        // Read-only sync: removing a YouTube like hides it in Lumina only.
        const hidden = new Set(prev.hiddenLikes);
        if (currentlyLiked && syncState.syncedLikedSongs.some(t => t.videoId === clean.videoId)) {
          hidden.add(clean.videoId);
        } else {
          hidden.delete(clean.videoId);
        }
        return {
          ...prev,
          hiddenLikes: [...hidden],
          likedSongs: currentlyLiked
            ? prev.likedSongs.filter((t) => t.videoId !== clean.videoId)
            : exists
              ? prev.likedSongs
              : [clean, ...prev.likedSongs],
        };
      });

    },
    [likedIds, scopeKey, syncState.syncedLikedSongs]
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

  const mergedRecentlyPlayed = state.recentlyPlayed;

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

      return created;
    },
    [scopeKey]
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
      playlistSeeds: syncState.playlistSeeds,
      savedAlbums: syncState.savedAlbums,
      subscribedArtists: syncState.subscribedArtists,
      ytmConnected: syncState.ytmConnected,
      isSyncing: syncState.isSyncing,
      lastSyncedAt: syncState.lastSyncedAt,
      syncIncomplete: syncState.syncIncomplete,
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
      removeFromPlaylist,
      reorderPlaylistTrack,
      isSubscribedArtist,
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
      removeFromPlaylist,
      reorderPlaylistTrack,
      isSubscribedArtist,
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
