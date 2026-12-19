import { formatTime, inCollection } from "./collection";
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

// Older workers only know about the Downloads shell. Keep using blob URLs
// until a worker with byte-range support has claimed this tab.
export function offlineAudioUrl(videoId: string): string | null {
  const worker = navigator.serviceWorker?.controller;
  if (!worker || new URL(worker.scriptURL).searchParams.get("audio") !== "1") return null;
  return /^(lumina|local)-[a-z0-9-]+$/.test(videoId) ? "/offline-audio/" + videoId : null;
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
  if (!inCollection(track.videoId)) throw new Error("This track is streaming only.");
  const res = await fetch(
    `/api/stream?videoId=${encodeURIComponent(track.videoId)}`
  );
  if (res.status !== 200 || !res.headers.get("content-type")?.startsWith("audio/")) {
    throw new Error(`Download failed (HTTP ${res.status})`);
  }

  const blob = await res.blob();
  const size = Number(res.headers.get("content-length"));
  if (!blob.size || (size && blob.size !== size)) {
    throw new Error("Incomplete audio download. Try again.");
  }
  return storeAudio(track, blob);
}

async function readDuration(url: string): Promise<number> {
  const audio = new Audio();
  try {
    await new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error("Cannot play this file. Try an MP3 instead."));
      const timer = setTimeout(fail, 15000);
      audio.onloadedmetadata = () => {
        clearTimeout(timer);
        if (Number.isFinite(audio.duration) && audio.duration > 0) resolve();
        else fail();
      };
      audio.onerror = () => { clearTimeout(timer); fail(); };
      audio.preload = "metadata";
      audio.src = url;
      audio.load();
    });
    return Math.round(audio.duration);
  } finally {
    audio.onerror = audio.onloadedmetadata = null;
    audio.removeAttribute("src");
    audio.load();
  }
}

export async function importAudio(file: File): Promise<OfflineTrackRecord> {
  if (!file.size || file.size > 100 * 1024 * 1024 || (file.type && !file.type.startsWith("audio/"))) {
    throw new Error("Choose an audio file up to 100 MB.");
  }
  const videoId = "local-" + crypto.randomUUID();
  const blob = file.slice(0, file.size, file.type);
  const url = URL.createObjectURL(blob);
  let staged = false;
  try {
    let durationSeconds: number;
    try {
      durationSeconds = await readDuration(url);
    } catch (error) {
      // Some media engines can read the file only through a seekable URL.
      const localUrl = offlineAudioUrl(videoId);
      if (!localUrl) throw error;
      const db = await getDb();
      await db.put("blobs", { videoId, blob, mimeType: blob.type });
      staged = true;
      durationSeconds = await readDuration(localUrl);
    }
    return await storeAudio({
      videoId,
      title: file.name.replace(/\.[^.]+$/, "") || file.name,
      artist: "On this device",
      durationSeconds,
      durationLabel: formatTime(durationSeconds),
      thumbnail: "/lumina-logo.png",
    }, blob);
  } catch (error) {
    if (staged) await deleteOfflineTrack(videoId);
    throw error;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function storeAudio(track: Track, blob: Blob): Promise<OfflineTrackRecord> {
  const mimeType = blob.type;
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
