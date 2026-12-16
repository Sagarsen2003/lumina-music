"use client";

import { openDB } from "idb";
import { equal, mergeLibrary, type CloudLibrary, type LibraryData } from "./library-merge";
import { readSettings, restoreSettings } from "./profile-settings";
import { getScopedStoreSnapshot, subscribeLiveStore, writeScopedLiveStore } from "./live-history";
import { isImport } from "./collection";
import type { LiveHistoryEntry, Track } from "@/types/music";

export type SyncStatus = "local" | "pending" | "syncing" | "synced" | "offline" | "error" | "large" | "expired";

interface Store {
  initial: LibraryData;
  read: () => LibraryData;
  save: (library: LibraryData) => void;
  subscribe: (listener: () => void) => () => void;
}

interface Snapshot {
  revision: number;
  library: CloudLibrary;
}

const shareable = (track: Track) => !isImport(track.videoId);
const sharedEntry = (entry: LiveHistoryEntry) => !isImport(entry.id) && (!entry.track || shareable(entry.track));

// Restore device-only items at their previous positions after a remote change.
function withImports<T>(shared: T[], current: T[], include: (item: T) => boolean) {
  const result = shared.slice();
  current.forEach((item, index) => {
    if (!include(item)) result.splice(index, 0, item);
  });
  return result;
}

export function startLibrarySync(profile: string, store: Store, status: (state: SyncStatus) => void) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: number | undefined;
  let running: Promise<void> | undefined;
  let applying = false;
  let dirty = false;

  function read(): CloudLibrary {
    const data = store.read();
    return {
      likedSongs: data.likedSongs.filter(shareable),
      recentlyPlayed: data.recentlyPlayed.filter(shareable),
      playlists: data.playlists.map(p => ({ ...p, tracks: p.tracks.filter(shareable) })),
      entries: getScopedStoreSnapshot(profile).entries.filter(sharedEntry),
      settings: readSettings(profile),
    };
  }

  function apply(data: CloudLibrary) {
    applying = true;
    try {
      const local = store.read();
      const lists = new Map(local.playlists.map(p => [p.id, p.tracks]));
      const next = {
        likedSongs: withImports(data.likedSongs, local.likedSongs, shareable),
        recentlyPlayed: withImports(data.recentlyPlayed, local.recentlyPlayed, shareable).slice(0, 25),
        playlists: data.playlists.map(p => ({
          ...p, tracks: withImports(p.tracks, lists.get(p.id) ?? [], shareable),
        })),
      };
      if (!equal(local, next)) store.save(next);
      const entries = getScopedStoreSnapshot(profile).entries;
      if (!equal(entries.filter(sharedEntry), data.entries)) {
        writeScopedLiveStore(profile, { entries: withImports(data.entries, entries, sharedEntry) });
      }
      if (!equal(readSettings(profile), data.settings)) restoreSettings(profile, data.settings);
    } finally {
      applying = false;
    }
  }

  async function request(revision: number, library?: CloudLibrary) {
    const response = await fetch("/api/library?revision=" + revision, {
      method: library ? "PUT" : "GET", cache: "no-store",
      headers: { "x-lumina-profile": profile, "Content-Type": "application/json" },
      body: library && JSON.stringify({ revision, library }),
      signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
    });
    if (!response.ok) throw response.status;
    return response.json();
  }

  async function reconcile() {
    signal.throwIfAborted();
    const db = await openDB("lumina-sync-v1", 1, {
      upgrade(database) { database.createObjectStore("bases"); },
    });
    try {
      // Keep the last confirmed snapshot outside localStorage's small quota.
      const base: Snapshot | undefined = await db.get("bases", profile);
      for (let attempt = 0; attempt < 3; attempt++) {
        const latest = await request(base?.revision ?? 0);
        signal.throwIfAborted();
        const remote = latest.library ?? (latest.revision ? base?.library : null);
        const local = read();
        const merged = remote ? mergeLibrary(
          base?.library ?? { ...store.initial, entries: [], settings: {} },
          local, remote
        ) : local;
        let revision = latest.revision;
        if (!equal(merged, remote)) {
          try {
            revision = (await request(revision, merged)).revision;
          } catch (error) {
            if (error === 409) continue;
            throw error;
          }
        }
        signal.throwIfAborted();
        // Reapply edits made while the upload was in flight.
        const current = read();
        const next = mergeLibrary(local, current, merged);
        if (!equal(current, next)) {
          apply(next);
          // A full browser cache must not turn failed writes into cloud deletions.
          if (!equal(read(), next)) throw new Error("Local storage unavailable");
        }
        if (base?.revision !== revision) await db.put("bases", { revision, library: merged }, profile);
        return;
      }
      throw new Error("Library changed during sync");
    } finally {
      db.close();
    }
  }

  async function run() {
    if (!navigator.onLine) return status("offline");
    status("syncing");
    try {
      if (navigator.locks) await navigator.locks.request("lumina-sync:" + profile, { signal }, reconcile);
      else await reconcile();
      if (!signal.aborted) status(dirty ? "pending" : "synced");
    } catch (error) {
      if (signal.aborted) return;
      if (!navigator.onLine) status("offline");
      else if (error === 401 || error === 403) status("expired");
      else status(error === 413 ? "large" : "error");
    }
  }

  function sync(): Promise<void> {
    if (signal.aborted) return Promise.resolve();
    window.clearTimeout(timer);
    if (running) return running;
    dirty = false;
    running = run().finally(() => {
      running = undefined;
      if (dirty && !signal.aborted) return sync();
    });
    return running;
  }

  const change = () => {
    if (applying || signal.aborted) return;
    dirty = true;
    status(navigator.onLine ? "pending" : "offline");
    window.clearTimeout(timer);
    timer = window.setTimeout(sync, 650);
  };
  const unsubscribe = store.subscribe(change);
  const unwatch = subscribeLiveStore(change);
  const visible = () => { if (!document.hidden || dirty) void sync(); };
  const poll = window.setInterval(() => { if (!document.hidden && navigator.onLine) void sync(); }, 60000);
  window.addEventListener("lumina-settings", change, { signal });
  window.addEventListener("online", sync, { signal });
  window.addEventListener("offline", () => status("offline"), { signal });
  document.addEventListener("visibilitychange", visible, { signal });
  void sync();

  return {
    sync,
    stop() {
      controller.abort();
      unsubscribe();
      unwatch();
      window.clearTimeout(timer);
      window.clearInterval(poll);
    },
  };
}
