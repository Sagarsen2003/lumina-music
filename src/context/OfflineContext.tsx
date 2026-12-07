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
import { getStreamCapabilities } from "@/lib/stream-prefetch";
import {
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
      const caps = await getStreamCapabilities();
      if (!caps.directStreamAvailable) {
        setOfflineError(
          "Offline downloads require a stream backend (local server or STREAM_BACKEND_URL)."
        );
        return;
      }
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
