"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import type { Track } from "@/types/music";
import {
  importAudio,
  deleteOfflineTrack,
  listOfflineRecords,
  saveTrackOffline,
  type OfflineTrackRecord,
} from "@/lib/offline-audio";

interface OfflineContextValue {
  offlineRecords: OfflineTrackRecord[];
  offlineTracks: Track[];
  totalOfflineBytes: number;
  offlineError: string | null;
  clearOfflineError: () => void;
  isOffline: (videoId: string) => boolean;
  isDownloading: (videoId: string) => boolean;
  attachAudio: (track: Track, file: File) => Promise<Track | null>;
  importFiles: (files: File[]) => Promise<void>;
  downloadTrack: (track: Track) => Promise<void>;
  removeOfflineTrack: (videoId: string) => Promise<void>;
}

const OfflineContext = createContext<OfflineContextValue | null>(null);

export function OfflineProvider({ children }: { children: React.ReactNode }) {
  const [offlineRecords, setOfflineRecords] = useState<OfflineTrackRecord[]>(
    []
  );
  const [downloadingIds, setDownloadingIds] = useState<string[]>([]);
  const [offlineError, setOfflineError] = useState<string | null>(null);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    // A new Next build has different script names. Install its complete offline
    // shell before retiring the previous one.
    const scripts = Array.from(document.scripts, script => script.src)
      .filter(src => src.startsWith(location.origin + "/_next/static/"));
    const version = scripts.join("").split("").reduce((hash, char) =>
      (Math.imul(31, hash) + char.charCodeAt(0)) >>> 0, 0);
    navigator.serviceWorker.register("/sw.js?v=" + version).catch(() => {
      setOfflineError("Offline reopening is unavailable in this browser.");
    });
  }, []);

  const clearOfflineError = useCallback(() => setOfflineError(null), []);

  useEffect(() => {
    let cancelled = false;
    listOfflineRecords()
      .then((records) => {
        if (!cancelled) setOfflineRecords(records);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const offlineSet = useMemo(
    () => new Set(offlineRecords.map((r) => r.track.videoId)),
    [offlineRecords]
  );

  const downloadingSet = useMemo(
    () => new Set(downloadingIds),
    [downloadingIds]
  );

  const isOffline = useCallback(
    (videoId: string) => offlineSet.has(videoId),
    [offlineSet]
  );

  const isDownloading = useCallback(
    (videoId: string) => downloadingSet.has(videoId),
    [downloadingSet]
  );

  const downloadTrack = useCallback(async (track: Track) => {
    setOfflineError(null);
    setDownloadingIds((prev) =>
      prev.includes(track.videoId) ? prev : [...prev, track.videoId]
    );
    try {
      const saved = await saveTrackOffline(track);
      setOfflineRecords((prev) => [
        saved,
        ...prev.filter((r) => r.track.videoId !== track.videoId),
      ]);
    } catch (err) {
      console.warn("[OfflineContext] downloadTrack failed:", err);
      setOfflineError(
        err instanceof Error
          ? err.message
          : "Unable to cache this track offline."
      );
    } finally {
      setDownloadingIds((prev) => prev.filter((id) => id !== track.videoId));
    }
  }, []);

  const attachAudio = useCallback(async (track: Track, file: File) => {
    setOfflineError(null);
    try {
      const record = await importAudio(file, track);
      setOfflineRecords(prev => [record, ...prev.filter(item => item.track.videoId !== track.videoId)]);
      return record.track;
    } catch (error) {
      setOfflineError(error instanceof Error ? error.message : "Could not save the audio file.");
      return null;
    }
  }, []);

  const importFiles = useCallback(async (files: File[]) => {
    setOfflineError(null);
    for (const file of files) {
      try {
        const record = await importAudio(file);
        setOfflineRecords(prev => [record, ...prev]);
      } catch (error) {
        setOfflineError(error instanceof Error ? error.message : "Could not save the file.");
      }
    }
  }, []);

  const removeOfflineTrack = useCallback(async (videoId: string) => {
    try {
      await deleteOfflineTrack(videoId);
      setOfflineRecords((prev) =>
        prev.filter((r) => r.track.videoId !== videoId)
      );
    } catch (err) {
      console.warn("[OfflineContext] removeOfflineTrack failed:", err);
    }
  }, []);

  const offlineTracks = useMemo(
    () => offlineRecords.map((r) => r.track),
    [offlineRecords]
  );

  const totalOfflineBytes = useMemo(
    () => offlineRecords.reduce((acc, r) => acc + (r.bytes || 0), 0),
    [offlineRecords]
  );

  const value = useMemo<OfflineContextValue>(
    () => ({
      offlineRecords,
      offlineTracks,
      totalOfflineBytes,
      offlineError,
      clearOfflineError,
      isOffline,
      isDownloading,
      attachAudio,
      importFiles,
      downloadTrack,
      removeOfflineTrack,
    }),
    [
      offlineRecords,
      offlineTracks,
      totalOfflineBytes,
      offlineError,
      clearOfflineError,
      isOffline,
      isDownloading,
      attachAudio,
      importFiles,
      downloadTrack,
      removeOfflineTrack,
    ]
  );

  return (
    <OfflineContext.Provider value={value}>{children}</OfflineContext.Provider>
  );
}

export function useOffline(): OfflineContextValue {
  const ctx = useContext(OfflineContext);
  if (!ctx) {
    throw new Error("useOffline must be used within an OfflineProvider");
  }
  return ctx;
}
