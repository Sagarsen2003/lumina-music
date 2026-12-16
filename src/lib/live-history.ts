"use client";

import { useCallback, useSyncExternalStore } from "react";
import type {
  AlbumSummary,
  LiveHistoryEntry,
  LiveHistoryItemKind,
  PlaylistSummary,
  Track,
} from "@/types/music";

const LIVE_HISTORY_PREFIX = "liquid-glass-music:live-history:v1:";
const MAX_LIVE_ENTRIES = 36;

export type PlaybackActivityInput =
  | { kind: "song"; track: Track }
  | { kind: "album"; album: AlbumSummary; seedTrack?: Track }
  | {
      kind: "playlist";
      playlist: PlaylistSummary;
      seedTrack?: Track;
    };

interface StoredLiveHistory {
  entries: LiveHistoryEntry[];
}

const DEFAULT_STORE: StoredLiveHistory = {
  entries: [],
};

let currentScopeKey = "guest";
const storeListeners = new Set<() => void>();
const storeCache = new Map<
  string,
  { raw: string | null; value: StoredLiveHistory }
>();

export function normalizeLiveHistoryKey(
  kind: LiveHistoryItemKind,
  id: string
): string {
  if (kind === "playlist") {
    return `playlist:${id.replace(/^VL/, "")}`;
  }
  return `${kind}:${id}`;
}

export function setLiveHistoryScopeKey(scopeKey: string): void {
  const normalized = (scopeKey || "guest").trim().toLowerCase() || "guest";
  if (normalized === currentScopeKey) return;
  currentScopeKey = normalized;
  for (const listener of storeListeners) {
    listener();
  }
}

function getStorageKey(scopeKey: string): string {
  return `${LIVE_HISTORY_PREFIX}${scopeKey}`;
}

function isValidEntry(candidate: unknown): candidate is LiveHistoryEntry {
  if (!candidate || typeof candidate !== "object") return false;
  const obj = candidate as Partial<LiveHistoryEntry>;
  if (
    obj.source !== "local" ||
    !["song", "album", "playlist"].includes(obj.kind ?? "") ||
    typeof obj.key !== "string" ||
    obj.key.length === 0 ||
    typeof obj.id !== "string" ||
    obj.id.length === 0 ||
    typeof obj.title !== "string" ||
    typeof obj.timestamp !== "number" ||
    !Number.isFinite(obj.timestamp)
  ) {
    return false;
  }
  if (obj.track !== undefined) {
    const t = obj.track as Partial<Track> | null;
    if (!t || typeof t.videoId !== "string" || typeof t.title !== "string") {
      return false;
    }
  }
  return true;
}

export function getScopedStoreSnapshot(scopeKey: string): StoredLiveHistory {
  if (typeof window === "undefined") return DEFAULT_STORE;
  try {
    const raw = window.localStorage.getItem(getStorageKey(scopeKey));
    const memo = storeCache.get(scopeKey);
    if (memo && memo.raw === raw) return memo.value;
    if (!raw) {
      storeCache.set(scopeKey, { raw, value: DEFAULT_STORE });
      return DEFAULT_STORE;
    }
    const parsed = JSON.parse(raw) as Partial<StoredLiveHistory>;
    const normalized: StoredLiveHistory = {
      entries: Array.isArray(parsed.entries)
        ? parsed.entries
            .filter(isValidEntry)
            .sort((a, b) => b.timestamp - a.timestamp)
            .slice(0, MAX_LIVE_ENTRIES)
        : [],
    };
    storeCache.set(scopeKey, { raw, value: normalized });
    return normalized;
  } catch {
    return DEFAULT_STORE;
  }
}

function getServerStoreSnapshot(): StoredLiveHistory {
  return DEFAULT_STORE;
}

export function subscribeLiveStore(listener: () => void): () => void {
  storeListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === getStorageKey(currentScopeKey)) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    storeListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function writeScopedLiveStore(scopeKey: string, next: StoredLiveHistory): void {
  const deduped = new Map<string, LiveHistoryEntry>();
  for (const item of next.entries) {
    const k = normalizeLiveHistoryKey(item.kind, item.id);
    const existing = deduped.get(k);
    if (!existing || item.timestamp >= existing.timestamp) {
      deduped.set(k, { ...item, key: k });
    }
  }
  const cleanNext: StoredLiveHistory = {
    entries: [...deduped.values()]
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, MAX_LIVE_ENTRIES),
  };

  const serialized = JSON.stringify(cleanNext);
  storeCache.set(scopeKey, { raw: serialized, value: cleanNext });
  try {
    window.localStorage.setItem(getStorageKey(scopeKey), serialized);
  } catch {
    // Ignore quota errors cleanly
  }
  for (const listener of storeListeners) {
    listener();
  }
}

export function activityInputToEntry(
  input: PlaybackActivityInput,
  timestamp = Date.now()
): LiveHistoryEntry {
  if (input.kind === "song") {
    const track = input.track;
    return {
      key: normalizeLiveHistoryKey("song", track.videoId),
      kind: "song",
      id: track.videoId,
      title: track.title || "Untitled Track",
      subtitle: track.artist || "YouTube Music",
      thumbnail: track.thumbnail || track.thumbnailHigh || "",
      explicit: Boolean(track.explicit),
      timestamp,
      source: "local",
      track,
    };
  }

  if (input.kind === "album") {
    const album = input.album;
    return {
      key: normalizeLiveHistoryKey("album", album.browseId),
      kind: "album",
      id: album.browseId,
      title: album.title || "Album",
      subtitle: album.artist || "Album",
      thumbnail: album.thumbnail || "",
      explicit: Boolean(album.explicit),
      timestamp,
      source: "local",
      album,
      track: input.seedTrack,
    };
  }

  const pl = input.playlist;
  const cleanId = pl.playlistId.replace(/^VL/, "");
  return {
    key: normalizeLiveHistoryKey(input.kind, cleanId),
    kind: input.kind,
    id: cleanId,
    title: pl.title || "Playlist",
    subtitle: pl.author || "YouTube Music",
    thumbnail: pl.thumbnail || "",
    timestamp,
    source: "local",
    playlist: pl,
    track: input.seedTrack,
  };
}

/** Update the local history store used by Home and Library. */
export function broadcastPlaybackActivity(
  input: PlaybackActivityInput,
  explicitScopeKey?: string
): LiveHistoryEntry {
  const entry = activityInputToEntry(input, Date.now());
  const scopeKey = explicitScopeKey || currentScopeKey;
  const prev = getScopedStoreSnapshot(scopeKey);
  writeScopedLiveStore(scopeKey, {
    ...prev,
    entries: [
      entry,
      ...prev.entries.filter(
        (item) => normalizeLiveHistoryKey(item.kind, item.id) !== entry.key
      ),
    ],
  });

  return entry;
}

export function useLiveHistory(explicitScopeKey?: string) {
  const scopeKey = explicitScopeKey || currentScopeKey;
  const getSnap = useCallback(
    () => getScopedStoreSnapshot(scopeKey),
    [scopeKey]
  );

  const store = useSyncExternalStore(
    subscribeLiveStore,
    getSnap,
    getServerStoreSnapshot
  );

  const recordActivity = useCallback(
    (input: PlaybackActivityInput) =>
      broadcastPlaybackActivity(input, scopeKey),
    [scopeKey]
  );

  const liveTracks = store.entries
    .filter((entry): entry is LiveHistoryEntry & { track: Track } =>
      Boolean(entry.kind === "song" && entry.track)
    )
    .map((entry) => entry.track);

  return {
    entries: store.entries,
    liveTracks,
    latestItem: store.entries[0] ?? null,
    latestTrack: liveTracks[0] ?? null,
    recordActivity,
  };
}
