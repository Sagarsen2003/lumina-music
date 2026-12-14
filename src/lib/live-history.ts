"use client";

import { readMusicHistory } from "./takeout-history";
import { isNativeTrack } from "@/lib/collection";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type {
  AlbumSummary,
  LiveHistoryEntry,
  LiveHistoryItemKind,
  PlaylistSummary,
  Track,
} from "@/types/music";

export const PLAYBACK_ACTIVITY_EVENT = "playback-activity";

const LIVE_HISTORY_PREFIX = "liquid-glass-music:live-history:v1:";
const MAX_LIVE_ENTRIES = 36;
const POLL_INTERVAL_MS = 15_000;
const FOCUS_COOLDOWN_MS = 3_000;

export type PlaybackActivityInput =
  | { kind: "song"; track: Track }
  | { kind: "album"; album: AlbumSummary; seedTrack?: Track }
  | {
      kind: "playlist" | "synced-playlist";
      playlist: PlaylistSummary;
      seedTrack?: Track;
    };

interface StoredLiveHistory {
  entries: LiveHistoryEntry[];
  lastExternalKeys: string[];
  lastExternalSyncAt: number | null;
}

const DEFAULT_STORE: StoredLiveHistory = {
  entries: [],
  lastExternalKeys: [],
  lastExternalSyncAt: null,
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
  if (kind === "playlist" || kind === "synced-playlist") {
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

function getScopedStoreSnapshot(scopeKey: string): StoredLiveHistory {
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
      lastExternalKeys: Array.isArray(parsed.lastExternalKeys)
        ? parsed.lastExternalKeys.filter(
            (k): k is string => typeof k === "string" && k.length > 0
          )
        : [],
      lastExternalSyncAt:
        typeof parsed.lastExternalSyncAt === "number"
          ? parsed.lastExternalSyncAt
          : null,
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

function subscribeLiveStore(listener: () => void): () => void {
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

function writeScopedLiveStore(scopeKey: string, next: StoredLiveHistory): void {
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
    lastExternalKeys: next.lastExternalKeys.slice(0, MAX_LIVE_ENTRIES),
    lastExternalSyncAt: next.lastExternalSyncAt,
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

export function importMusicHistory(scopeKey: string, json: string) {
  const plays = readMusicHistory(json, MAX_LIVE_ENTRIES);
  if (!plays.length) return null;
  const previous = getScopedStoreSnapshot(scopeKey);
  const imported = plays.map(({ track, timestamp }) =>
    activityInputToEntry({ kind: "song", track }, timestamp)
  );
  writeScopedLiveStore(scopeKey, { ...previous, entries: [...imported, ...previous.entries] });
  const visible = getScopedStoreSnapshot(scopeKey).entries;
  return imported.filter(entry => visible.some(item =>
    item.key === entry.key && item.timestamp === entry.timestamp
  )).length;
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

/**
 * Zero-latency client event bus: immediately promotes the played song, album,
 * or playlist to slot #1 in scoped `localStorage` and broadcasts a DOM
 * `playback-activity` CustomEvent so Speed Dial, Listen Again & Quick Picks
 * react instantaneously.
 */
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

  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<LiveHistoryEntry>(PLAYBACK_ACTIVITY_EVENT, {
        detail: entry,
      })
    );
  }
  return entry;
}

/**
 * Merges incoming official YouTube Music history entries with local history.
 * Preserves local play ordering when external history hasn't changed, and detects
 * newly played/promoted external items so they move straight to #1.
 */
export function mergeExternalLiveHistory(
  scopeKey: string,
  incomingItems: LiveHistoryEntry[]
): { newExternalCount: number; latestExternalItem: LiveHistoryEntry | null } {
  const now = Date.now();
  const prev = getScopedStoreSnapshot(scopeKey);
  const existingByKey = new Map(
    prev.entries.map((item) => [
      normalizeLiveHistoryKey(item.kind, item.id),
      item,
    ])
  );
  const prevExternalKeys = prev.lastExternalKeys;
  const prevExtKeySet = new Set(prevExternalKeys);
  const prevHeadKey = prevExternalKeys[0] ?? null;

  const incomingKeys = incomingItems.map((item) =>
    normalizeLiveHistoryKey(item.kind, item.id)
  );

  let newExternalCount = 0;
  let latestExternalItem: LiveHistoryEntry | null = null;
  const mergedMap = new Map(existingByKey);

  incomingItems.forEach((rawItem, idx) => {
    const key = normalizeLiveHistoryKey(rawItem.kind, rawItem.id);
    const existing = existingByKey.get(key);
    const recentlyPlayedLocally =
      existing &&
      existing.source === "local" &&
      now - existing.timestamp < 2 * 60 * 1000;

    const prevRank = prevExternalKeys.indexOf(key);
    const isNewlyAppeared =
      prevExternalKeys.length > 0
        ? idx < 8 && !prevExtKeySet.has(key)
        : idx < 10 && !recentlyPlayedLocally;

    const jumpedUp =
      prevExternalKeys.length > 0 &&
      idx < 4 &&
      ((prevRank > idx && prevRank !== -1) || (idx === 0 && prevHeadKey !== null && key !== prevHeadKey));

    let resolvedTimestamp: number;
    if ((isNewlyAppeared || jumpedUp) && !recentlyPlayedLocally) {
      resolvedTimestamp = now - idx * 500;
      newExternalCount += 1;
      if (!latestExternalItem) {
        latestExternalItem = {
          ...rawItem,
          key,
          timestamp: resolvedTimestamp,
          source: "ytmusic",
        };
      }
    } else if (existing) {
      resolvedTimestamp = existing.timestamp;
    } else {
      // Initial backfill behind recent local plays so user's immediate click stays #1
      resolvedTimestamp = Math.min(rawItem.timestamp, now - 60_000 - idx * 1000);
    }

    const mergedEntry: LiveHistoryEntry = {
      ...rawItem,
      key,
      timestamp: resolvedTimestamp,
      source: existing?.source === "local" && recentlyPlayedLocally ? "local" : "ytmusic",
      track: rawItem.track ?? existing?.track,
      album: rawItem.album ?? existing?.album,
      playlist: rawItem.playlist ?? existing?.playlist,
      thumbnail: rawItem.thumbnail || existing?.thumbnail || "",
    };

    const currentBest = mergedMap.get(key);
    if (!currentBest || mergedEntry.timestamp >= currentBest.timestamp) {
      mergedMap.set(key, mergedEntry);
    }
  });

  writeScopedLiveStore(scopeKey, {
    entries: [...mergedMap.values()],
    lastExternalKeys:
      incomingKeys.length > 0 ? incomingKeys : prev.lastExternalKeys,
    lastExternalSyncAt: now,
  });

  return { newExternalCount, latestExternalItem };
}

/** Reactive hook reading instant local + external YouTube Music listening history. */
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
    lastExternalSyncAt: store.lastExternalSyncAt,
    recordActivity,
  };
}

/**
 * Root coordinator hook mounted once in `MusicApp` to:
 * 1) Relay local `playback-activity` events to `POST /api/sync/record-play`
 *    whenever YouTube Music cookies or Google OAuth are active.
 * 2) Poll `GET /api/sync/live-history` every 30s and on `window` `focus` /
 *    `visibilitychange`, triggering toast when new external plays are detected.
 */
async function performLiveHistoryFetch(params: {
  scopeKey: string;
  ytmConnected: boolean;
  isAuthenticated: boolean;
  manual?: boolean;
  bypassCooldown?: boolean;
  onExternalPlaysDetected: (count: number) => void;
}): Promise<{ newExternalCount: number; connected: boolean }> {
  const {
    scopeKey,
    ytmConnected,
    isAuthenticated,
    manual = false,
    bypassCooldown = false,
    onExternalPlaysDetected,
  } = params;
  const bypass = manual || bypassCooldown;
  const now = Date.now();
  const snapshot = getScopedStoreSnapshot(scopeKey);
  if (
    !bypass &&
    snapshot.lastExternalSyncAt &&
    now - snapshot.lastExternalSyncAt < FOCUS_COOLDOWN_MS
  ) {
    return { newExternalCount: 0, connected: ytmConnected || isAuthenticated };
  }

  try {
    const res = await fetch(
      `/api/sync/live-history${manual ? `?manual=1&t=${now}` : ""}`,
      { cache: "no-store" }
    );
    if (!res.ok) {
      return { newExternalCount: 0, connected: false };
    }
    const data = (await res.json()) as {
      connected?: boolean;
      items?: LiveHistoryEntry[];
    };
    const items = Array.isArray(data.items) ? data.items : [];
    if (items.length > 0) {
      const { newExternalCount } = mergeExternalLiveHistory(scopeKey, items);
      if (newExternalCount > 0) {
        onExternalPlaysDetected(newExternalCount);
      }
      return { newExternalCount, connected: Boolean(data.connected) };
    }
    return { newExternalCount: 0, connected: Boolean(data.connected) };
  } catch {
    return { newExternalCount: 0, connected: false };
  }
}

export function useLiveHistorySyncEngine(options: {
  scopeKey: string;
  ytmConnected: boolean;
  isAuthenticated: boolean;
  onExternalPlaysDetected: (count: number) => void;
}) {
  const { scopeKey, ytmConnected, isAuthenticated, onExternalPlaysDetected } =
    options;
  const [isSyncingLive, setIsSyncingLive] = useState(false);

  // Sync module scope immediately on user sign-in/out change
  useEffect(() => {
    setLiveHistoryScopeKey(scopeKey);
  }, [scopeKey]);

  const syncLiveHistoryNow = useCallback(
    async (params?: { manual?: boolean; bypassCooldown?: boolean }) => {
      const manual = Boolean(params?.manual);
      if (manual) {
        setIsSyncingLive(true);
      }
      try {
        return await performLiveHistoryFetch({
          scopeKey,
          ytmConnected,
          isAuthenticated,
          manual,
          bypassCooldown: params?.bypassCooldown,
          onExternalPlaysDetected,
        });
      } finally {
        if (manual) {
          setIsSyncingLive(false);
        }
      }
    },
    [isAuthenticated, onExternalPlaysDetected, scopeKey, ytmConnected]
  );

  // Listen for instant in-app `playback-activity` events and report to server
  useEffect(() => {
    const onPlaybackActivity = (e: Event) => {
      const detail = (e as CustomEvent<LiveHistoryEntry>).detail;
      if (!detail || detail.source !== "local") return;
      if (detail.track && isNativeTrack(detail.track.videoId)) return;
      if (!ytmConnected && !isAuthenticated) return;

      fetch("/api/sync/record-play", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          kind: detail.kind,
          id: detail.id,
          title: detail.title,
          subtitle: detail.subtitle,
          thumbnail: detail.thumbnail,
          explicit: detail.explicit,
          track: detail.track,
          album: detail.album,
          playlist: detail.playlist,
        }),
      }).catch(() => {});
    };

    window.addEventListener(PLAYBACK_ACTIVITY_EVENT, onPlaybackActivity);
    return () => {
      window.removeEventListener(PLAYBACK_ACTIVITY_EVENT, onPlaybackActivity);
    };
  }, [isAuthenticated, ytmConnected]);

  // 30-second live polling + immediate tab-focus / visibilitychange auto-sync
  useEffect(() => {
    if (!isAuthenticated && !ytmConnected) return;
    let cancelled = false;
    const runPoll = (bypassCooldown = false) => {
      if (cancelled) return;
      void performLiveHistoryFetch({
        scopeKey,
        ytmConnected,
        isAuthenticated,
        bypassCooldown,
        onExternalPlaysDetected,
      });
    };

    runPoll(true);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "hidden") return;
      runPoll(false);
    }, POLL_INTERVAL_MS);

    const onWindowFocus = () => runPoll(false);
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        runPoll(false);
      }
    };
    const onBridgeConnected = () => runPoll(true);

    window.addEventListener("focus", onWindowFocus);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("ytm-bridge-connected", onBridgeConnected);
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onWindowFocus);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("ytm-bridge-connected", onBridgeConnected);
    };
  }, [isAuthenticated, onExternalPlaysDetected, scopeKey, ytmConnected]);

  return {
    isSyncingLive,
    syncLiveHistoryNow,
  };
}
