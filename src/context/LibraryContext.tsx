"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { signOut, useSession } from "next-auth/react";
import type {
  LibraryExportPayload,
  Track,
  UserPlaylist,
} from "@/types/music";
import { setLiveHistoryScopeKey, writeScopedLiveStore } from "@/lib/live-history";
import { selectSettings } from "@/lib/profile-settings";
import { startLibrarySync, type SyncStatus } from "@/lib/library-sync";
import type { LibraryData as StoredLibraryState } from "@/lib/library-merge";

export interface AccountUserProfile {
  name: string | null;
  email: string | null;
  image: string | null;
}

const LEGACY_V1_KEY = "liquid-glass-music:library:v1";
const STORAGE_PREFIX = "liquid-glass-music:library:v2:";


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

interface LibraryContextValue {
  likedSongs: Track[];
  playlists: UserPlaylist[];
  recentlyPlayed: Track[];
  scopeKey: string;
  syncStatus: SyncStatus;
  syncNow: () => Promise<void>;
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

  const userEmail = userProfile?.email?.toLowerCase() ?? null;
  const scopeKey = session?.profileId || "guest";
  const authLoading = status === "loading";
  const syncRef = useRef<ReturnType<typeof startLibrarySync> | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("local");
  const syncNow = useCallback(async () => { await syncRef.current?.sync(); }, []);

  useEffect(() => {
    setLiveHistoryScopeKey(scopeKey);
    const cleanup = selectSettings(scopeKey);
    if (scopeKey === "guest" || authLoading) return cleanup;

    // Claim the previous signed-in cache once. Guest data always stays separate.
    if (userEmail) {
      try {
        for (const prefix of [STORAGE_PREFIX, "liquid-glass-music:live-history:v1:", "liquid-glass-music:speed-dial-pins:v1:"]) {
          const legacy = localStorage.getItem(prefix + userEmail);
          if (legacy && !localStorage.getItem(prefix + scopeKey)) {
            localStorage.setItem(prefix + scopeKey, legacy);
            localStorage.removeItem(prefix + userEmail);
            window.dispatchEvent(new StorageEvent("storage", { key: prefix + scopeKey }));
          }
        }
      } catch { /* Storage access will be retried by the sync controller. */ }
    }
    const controller = startLibrarySync(scopeKey, {
      initial: DEFAULT_STATE,
      read: () => {
        // Never treat blocked storage as an intentionally empty library.
        readRawWithLegacyMigration(scopeKey);
        return getScopedSnapshot(scopeKey);
      },
      save: data => updateScopedLibraryStore(scopeKey, () => data),
      subscribe: subscribeLibraryStore,
    }, setSyncStatus);
    syncRef.current = controller;
    return () => {
      controller.stop();
      syncRef.current = null;
      cleanup();
    };
  }, [scopeKey, authLoading, userEmail]);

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

  const signOutAccount = useCallback(async () => {
    await syncNow();
    await signOut({ redirect: false });
  }, [syncNow]);

  const likedIds = useMemo(
    () => new Set(state.likedSongs.map((t) => t.videoId)),
    [state.likedSongs]
  );

  const isLiked = useCallback(
    (videoId: string) => likedIds.has(videoId),
    [likedIds]
  );

  const toggleLike = useCallback(
    (track: Track) => {
      const clean = sanitizeTrack(track);

      updateScopedLibraryStore(scopeKey, (prev) => {
        const exists = prev.likedSongs.some((t) => t.videoId === clean.videoId);
        return {
          ...prev,
          likedSongs: exists
            ? prev.likedSongs.filter((t) => t.videoId !== clean.videoId)
            : [clean, ...prev.likedSongs],
        };
      });
    },
    [scopeKey]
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
    writeScopedLiveStore(scopeKey, { entries: [] });
    updateScopedLibraryStore(scopeKey, (prev) => ({
      ...prev,
      recentlyPlayed: [],
    }));
  }, [scopeKey]);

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

  const exportLibrary = useCallback((): LibraryExportPayload => {
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      likedSongs: state.likedSongs,
      playlists: state.playlists,
      recentlyPlayed: state.recentlyPlayed,
    };
  }, [state.likedSongs, state.playlists, state.recentlyPlayed]);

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
      likedSongs: state.likedSongs,
      playlists: state.playlists,
      recentlyPlayed: state.recentlyPlayed,
      scopeKey,
      syncStatus: scopeKey === "guest" ? "local" : syncStatus,
      syncNow,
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
      signOutAccount,
      exportLibrary,
      downloadLibraryExport,
      importLibrary,
    }),
    [
      state.likedSongs,
      state.playlists,
      state.recentlyPlayed,
      scopeKey,
      syncStatus,
      syncNow,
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
