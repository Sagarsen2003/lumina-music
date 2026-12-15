"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";

export interface SpeedDialEntry {
  key: string;
  kind: "song" | "album" | "playlist" | "artist";
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  explicit?: boolean;
  track?: Track;
  album?: AlbumSummary;
  playlist?: PlaylistSummary;
  artist?: ArtistSummary;
}

const SPEED_DIAL_PINS_PREFIX = "liquid-glass-music:speed-dial-pins:v1:";
const MAX_SPEED_DIAL_PINS = 27;

const EMPTY_PINS: SpeedDialEntry[] = [];
const pinListeners = new Set<() => void>();
const pinMemoByKey = new Map<
  string,
  { raw: string | null; value: SpeedDialEntry[] }
>();

function getPinsStorageKey(scopeKey?: string | null): string {
  const safeScope = (scopeKey || "guest").trim().toLowerCase() || "guest";
  return `${SPEED_DIAL_PINS_PREFIX}${safeScope}`;
}

function isValidEntry(candidate: unknown): candidate is SpeedDialEntry {
  if (!candidate || typeof candidate !== "object") return false;
  const obj = candidate as Partial<SpeedDialEntry>;
  return (
    typeof obj.key === "string" &&
    obj.key.length > 0 &&
    typeof obj.id === "string" &&
    obj.id.length > 0 &&
    typeof obj.title === "string" &&
    ["song", "album", "playlist", "artist"].includes(obj.kind ?? "")
  );
}

function getPinsSnapshot(storageKey: string): SpeedDialEntry[] {
  if (typeof window === "undefined") return EMPTY_PINS;
  try {
    const raw = window.localStorage.getItem(storageKey);
    const memo = pinMemoByKey.get(storageKey);
    if (memo && raw === memo.raw) return memo.value;
    if (!raw) {
      pinMemoByKey.set(storageKey, { raw, value: EMPTY_PINS });
      return EMPTY_PINS;
    }
    const parsed = JSON.parse(raw) as unknown;
    const cleaned = Array.isArray(parsed)
      ? parsed.filter(isValidEntry).slice(0, MAX_SPEED_DIAL_PINS)
      : EMPTY_PINS;
    pinMemoByKey.set(storageKey, { raw, value: cleaned });
    return cleaned;
  } catch {
    return EMPTY_PINS;
  }
}

function getServerPinsSnapshot(): SpeedDialEntry[] {
  return EMPTY_PINS;
}

function writePins(storageKey: string, entries: SpeedDialEntry[]): void {
  const trimmed = entries.slice(0, MAX_SPEED_DIAL_PINS);
  try {
    const serialized = JSON.stringify(trimmed);
    pinMemoByKey.set(storageKey, { raw: serialized, value: trimmed });
    window.localStorage.setItem(storageKey, serialized);
  } catch {
    pinMemoByKey.set(storageKey, { raw: null, value: trimmed });
  }
  for (const listener of pinListeners) {
    listener();
  }
}

export function useSpeedDialPins(scopeKey = "guest") {
  const storageKey = useMemo(() => getPinsStorageKey(scopeKey), [scopeKey]);

  const subscribe = useCallback(
    (listener: () => void) => {
      pinListeners.add(listener);
      const onStorage = (e: StorageEvent) => {
        if (e.key === storageKey) listener();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        pinListeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },
    [storageKey]
  );

  const getSnapshot = useCallback(
    () => getPinsSnapshot(storageKey),
    [storageKey]
  );

  const pinnedEntries = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerPinsSnapshot
  );

  const pinnedKeySet = useMemo(
    () => new Set(pinnedEntries.map((entry) => entry.key)),
    [pinnedEntries]
  );

  const togglePin = useCallback(
    (entry: SpeedDialEntry): boolean => {
      const current = getPinsSnapshot(storageKey);
      const exists = current.some((item) => item.key === entry.key);
      if (exists) {
        writePins(
          storageKey,
          current.filter((item) => item.key !== entry.key)
        );
        return false;
      }
      writePins(storageKey, [entry, ...current]);
      return true;
    },
    [storageKey]
  );

  return {
    pinnedEntries,
    pinnedKeySet,
    togglePin,
  };
}
