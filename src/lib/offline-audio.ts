import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Track } from "@/types/music";

export interface OfflineTrackRecord {
  track: Track;
  savedAt: number;
  bytes: number;
}

interface OfflineAudioDB extends DBSchema {
  tracks: {
    key: string;
    value: OfflineTrackRecord;
  };
  blobs: {
    key: string;
    value: {
      videoId: string;
      blob: Blob;
      mimeType: string;
    };
  };
}

const DB_NAME = "liquid-glass-offline-v1";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<OfflineAudioDB>> | null = null;

function getDb(): Promise<IDBPDatabase<OfflineAudioDB>> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("IndexedDB unavailable during SSR"));
  }
  if (!dbPromise) {
    dbPromise = openDB<OfflineAudioDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("tracks")) {
          db.createObjectStore("tracks", { keyPath: "track.videoId" });
        }
        if (!db.objectStoreNames.contains("blobs")) {
          db.createObjectStore("blobs", { keyPath: "videoId" });
        }
      },
    });
  }
  return dbPromise;
}

export async function listOfflineRecords(): Promise<OfflineTrackRecord[]> {
  try {
    const db = await getDb();
    const all = await db.getAll("tracks");
    return all.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function getOfflineBlobUrl(
  videoId: string
): Promise<string | null> {
  try {
    const db = await getDb();
    const record = await db.get("blobs", videoId);
    if (!record?.blob) return null;
    return URL.createObjectURL(record.blob);
  } catch {
    return null;
  }
}

export async function saveTrackOffline(
  track: Track
): Promise<OfflineTrackRecord> {
  const res = await fetch(
    `/api/stream?videoId=${encodeURIComponent(track.videoId)}`
  );
  if (!res.ok) {
    throw new Error(`Download failed (HTTP ${res.status})`);
  }

  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new Error("Downloaded audio stream was empty");
  }
  const mimeType =
    res.headers.get("content-type") || blob.type || "audio/mp4";
  const record: OfflineTrackRecord = {
    track,
    savedAt: Date.now(),
    bytes: blob.size,
  };

  const db = await getDb();
  const tx = db.transaction(["tracks", "blobs"], "readwrite");
  await Promise.all([
    tx.objectStore("tracks").put(record),
    tx.objectStore("blobs").put({
      videoId: track.videoId,
      blob,
      mimeType,
    }),
    tx.done,
  ]);

  return record;
}

export async function deleteOfflineTrack(videoId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(["tracks", "blobs"], "readwrite");
  await Promise.all([
    tx.objectStore("tracks").delete(videoId),
    tx.objectStore("blobs").delete(videoId),
    tx.done,
  ]);
}
