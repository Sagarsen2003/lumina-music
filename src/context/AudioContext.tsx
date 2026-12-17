"use client";

import { gainsAt, onlineGain, overlapSeconds, scheduleFade } from "@/lib/audio-transition";
import { confirmSource, nextSource, preferredSource, prepareNextSource } from "@/lib/playback-sources";
import { isNativeTrack, isImport, inCollection } from "@/lib/collection";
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
import type { PaletteColors, RepeatMode, Track } from "@/types/music";
import { readSetting, writeSetting } from "@/lib/profile-settings";
import type { DspSettings } from "@/lib/library-merge";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";
import { upgradeArtworkUrl } from "@/lib/format";
import { broadcastPlaybackActivity } from "@/lib/live-history";
import { getOfflineBlobUrl } from "@/lib/offline-audio";
import {
  getStreamCapabilities,
  warmStreamBatch,
} from "@/lib/stream-prefetch";
import {
  getYtFallbackCurrentTime,
  getYtFallbackDuration,
  getYtFallbackState,
  loadYtFallbackVideo,
  pauseYtFallback,
  playYtFallback,
  seekYtFallback,
  setYtFallbackVolume,
  setYtTransitionGain,
  stopYtFallback,
  subscribeYtFallbackEvents,
  warmYtFallbackPlayer,
  YT_STATE,
} from "@/lib/yt-iframe-player";
import {
  EQ_FREQUENCIES,
  EQ_PRESETS,
  type EqPresetId,
} from "@/lib/audio-eq";

export const DEFAULT_PALETTE: PaletteColors = {
  vibrant: "#ff2d55",
  darkVibrant: "#7c1438",
  lightVibrant: "#ff7a96",
  muted: "#5e5ce6",
  darkMuted: "#1a183b",
  accent: "#32ade6",
};

const DEFAULT_DSP: DspSettings = {
  eqBands: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPreset: "flat",
  normalizationEnabled: true,
  isAutoplayEnabled: true,
  crossfadeEnabled: true,
  crossfadeSeconds: 4,
};

const dspListeners = new Set<() => void>();
let dspMemo: { raw: string | null; value: DspSettings } | null = null;

function parseDspSnapshot(raw: string | null): DspSettings {
  if (!raw) return DEFAULT_DSP;
  try {
    const parsed = JSON.parse(raw) as Partial<DspSettings>;
    const rawFadeSec = Number(parsed.crossfadeSeconds);
    return {
      eqBands:
        Array.isArray(parsed.eqBands) && parsed.eqBands.length === 10
          ? parsed.eqBands.map((n) => Math.max(-12, Math.min(12, Number(n) || 0)))
          : DEFAULT_DSP.eqBands,
      eqPreset: parsed.eqPreset ?? "flat",
      normalizationEnabled:
        typeof parsed.normalizationEnabled === "boolean"
          ? parsed.normalizationEnabled
          : true,
      isAutoplayEnabled:
        typeof parsed.isAutoplayEnabled === "boolean"
          ? parsed.isAutoplayEnabled
          : true,
      crossfadeEnabled:
        typeof parsed.crossfadeEnabled === "boolean"
          ? parsed.crossfadeEnabled
          : DEFAULT_DSP.crossfadeEnabled,
      crossfadeSeconds:
        Number.isFinite(rawFadeSec) && rawFadeSec >= 1 && rawFadeSec <= 12
          ? Math.round(rawFadeSec)
          : DEFAULT_DSP.crossfadeSeconds,
    };
  } catch {
    return DEFAULT_DSP;
  }
}

function getDspClientSnapshot(): DspSettings {
  if (typeof window === "undefined") return DEFAULT_DSP;
  try {
    const raw = readSetting("dsp");
    if (dspMemo && dspMemo.raw === raw) return dspMemo.value;
    const value = parseDspSnapshot(raw);
    dspMemo = { raw, value };
    return value;
  } catch {
    return DEFAULT_DSP;
  }
}

function getDspServerSnapshot(): DspSettings {
  return DEFAULT_DSP;
}

function subscribeDsp(listener: () => void): () => void {
  dspListeners.add(listener);
  window.addEventListener("lumina-settings", listener);
  return () => {
    dspListeners.delete(listener);
    window.removeEventListener("lumina-settings", listener);
  };
}

function updateStoredDsp(updater: (prev: DspSettings) => DspSettings): void {
  const prev = getDspClientSnapshot();
  const next = updater(prev);
  try {
    const serialized = JSON.stringify(next);
    dspMemo = { raw: serialized, value: next };
    writeSetting("dsp", serialized);
  } catch {
    dspMemo = { raw: dspMemo?.raw ?? null, value: next };
  }
  for (const listener of dspListeners) {
    listener();
  }
}

interface AudioTimeContextValue {
  currentTime: number;
  duration: number;
}

interface AudioContextValue {
  queue: Track[];
  currentIndex: number;
  currentTrack: Track | null;
  upNextTracks: Track[];
  isPlaying: boolean;
  isBuffering: boolean;
  activeEngine: "audio" | "youtube";
  streamError: string | null;
  volume: number;
  isMuted: boolean;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  palette: PaletteColors;
  isExpandedPlayer: boolean;
  isQueueOpen: boolean;
  isEqOpen: boolean;
  eqBands: number[];
  eqPreset: EqPresetId;
  normalizationEnabled: boolean;
  isAutoplayEnabled: boolean;
  crossfadeEnabled: boolean;
  crossfadeSeconds: number;
  setExpandedPlayer: (open: boolean) => void;
  setQueueOpen: (open: boolean) => void;
  setEqOpen: (open: boolean) => void;
  setEqBand: (index: number, db: number) => void;
  applyEqPreset: (presetId: Exclude<EqPresetId, "custom">) => void;
  toggleNormalization: () => void;
  toggleAutoplay: () => void;
  toggleCrossfade: () => void;
  setCrossfadeSeconds: (seconds: number) => void;
  playTrack: (track: Track, newQueue?: Track[], startIndex?: number) => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  playRadio: (seed: Track, remaining?: Track[]) => void;
  togglePlayPause: () => void;
  nextTrack: () => void;
  previousTrack: () => void;
  seek: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  playNextInQueue: (track: Track) => void;
  reorderUpcoming: (fromUpNextIdx: number, toUpNextIdx: number) => void;
  setUpcomingTracks: (nextUpcoming: Track[]) => void;
  removeUpcomingAt: (upNextIdx: number) => void;
  jumpToQueueIndex: (queueIdx: number) => void;
  clearUpcoming: () => void;
  refreshCurrentStream: () => void;
}

const AudioEngineContext = createContext<AudioContextValue | null>(null);
const AudioTimeContext = createContext<AudioTimeContextValue>({
  currentTime: 0,
  duration: 0,
});

export function shuffleTracks(tracks: Track[], keepIndex = -1): Track[] {
  if (tracks.length <= 1) return [...tracks];
  const active = tracks[keepIndex];
  const rest = tracks.filter((_, idx) => idx !== keepIndex);
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return active ? [active, ...rest] : rest;
}

interface WebAudioGraph {
  ctx: AudioContext;
  deckGains: [GainNode, GainNode];
  filters: BiquadFilterNode[];
  compressor: DynamicsCompressorNode;
  masterGain: GainNode;
}

export function AudioProvider({ children }: { children: React.ReactNode }) {
  const { recordPlay } = useLibrary();
  const { isOffline } = useOffline();

  const [queue, setQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [activeEngine, setActiveEngine] = useState<"audio" | "youtube">("audio");
  const [streamError, setStreamError] = useState<string | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.85);
  const [isMuted, setIsMuted] = useState(false);
  const [isShuffled, setIsShuffled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const [palette, setPalette] = useState<PaletteColors>(DEFAULT_PALETTE);
  const [isExpandedPlayer, setExpandedPlayer] = useState(false);
  const [isQueueOpen, setQueueOpen] = useState(false);
  const [isEqOpen, setEqOpen] = useState(false);
  const [playSessionId, setPlaySessionId] = useState(0);

  const dsp = useSyncExternalStore(
    subscribeDsp,
    getDspClientSnapshot,
    getDspServerSnapshot
  );

  // Dual HTML5 Audio decks for gapless playback
  const deckARef = useRef<HTMLAudioElement | null>(null);
  const deckBRef = useRef<HTMLAudioElement | null>(null);
  const blobUrlRef = useRef<[string | null, string | null]>([null, null]);
  const activeDeckRef = useRef<0 | 1>(0);
  const preloadedVideoIdRef = useRef<string | null>(null);
  const seededQueueRef = useRef<Track[] | null>(null);
  const pendingRadio = useRef<{ list: Track[]; result: Promise<Track[] | undefined> } | null>(null);
  const qualifiedPlayRef = useRef<{
    sessionId: number;
    remainingMs: number;
    fired: boolean;
  }>({ sessionId: 0, remainingMs: 3100, fired: false });
  const webAudioRef = useRef<WebAudioGraph | null>(null);
  const deckGainLevelsRef = useRef<[number, number]>([1, 1]);
  const crossfadeRef = useRef<{
    active: boolean;
    timerId: number | null;
    fromDeck: 0 | 1;
    toDeck: 0 | 1;
  }>({ active: false, timerId: null, fromDeck: 0, toDeck: 1 });
  const crossfadeTokenRef = useRef(0);
  const deckLoadTokenRef = useRef<[number, number]>([0, 0]);
  const pendingMetaHandlerRef = useRef<[(() => void) | null, (() => void) | null]>([
    null,
    null,
  ]);
  const unshuffledQueueRef = useRef<Track[]>([]);
  const isOfflineRef = useRef(isOffline);
  const recordPlayRef = useRef(recordPlay);
  const activeEngineRef = useRef<"audio" | "youtube">("audio");
  const directStreamAvailableRef = useRef<boolean | null>(null);
  const ytFallbackSessionRef = useRef<{
    track: Track;
    playVideoId: string;
    attempted: string[];
    resolving?: AbortController;
  } | null>(null);
  const ytTimerRef = useRef<number | null>(null);
  const ytFadeTimerRef = useRef<number | null>(null);

  const queueRef = useRef<Track[]>([]);
  const currentIndexRef = useRef(-1);
  const repeatModeRef = useRef<RepeatMode>("off");
  const volumeRef = useRef(0.85);
  const isMutedRef = useRef(false);
  const isShuffledRef = useRef(false);
  const dspRef = useRef<DspSettings>(dsp);
  const retryStateRef = useRef<{
    videoId: string | null;
    attempts: number;
    resumeTime: number;
  }>({
    videoId: null,
    attempts: 0,
    resumeTime: 0,
  });

  useEffect(() => {
    isOfflineRef.current = isOffline;
  }, [isOffline]);

  useEffect(() => {
    recordPlayRef.current = recordPlay;
  }, [recordPlay]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    repeatModeRef.current = repeatMode;
  }, [repeatMode]);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isShuffledRef.current = isShuffled;
  }, [isShuffled]);

  useEffect(() => {
    dspRef.current = dsp;
  }, [dsp]);

  const currentTrack =
    currentIndex >= 0 && currentIndex < queue.length ? queue[currentIndex] : null;

  const upNextTracks = useMemo(() => {
    if (currentIndex < 0 || currentIndex >= queue.length - 1) return [];
    return queue.slice(currentIndex + 1);
  }, [queue, currentIndex]);

  const getDeck = useCallback((idx: 0 | 1) => {
    return idx === 0 ? deckARef.current : deckBRef.current;
  }, []);

  const getActiveDeck = useCallback(() => {
    return getDeck(activeDeckRef.current);
  }, [getDeck]);

  const stopYtTimer = useCallback(() => {
    if (ytFadeTimerRef.current !== null) {
      window.clearTimeout(ytFadeTimerRef.current);
      ytFadeTimerRef.current = null;
    }
    if (ytTimerRef.current !== null && typeof window !== "undefined") {
      window.clearInterval(ytTimerRef.current);
      ytTimerRef.current = null;
    }
  }, []);

  const getActiveCurrentTime = useCallback(() => {
    if (activeEngineRef.current === "youtube") {
      return getYtFallbackCurrentTime();
    }
    return getActiveDeck()?.currentTime ?? 0;
  }, [getActiveDeck]);

  const revokeDeckBlob = useCallback((deckIdx: 0 | 1) => {
    const existing = blobUrlRef.current[deckIdx];
    if (existing) {
      URL.revokeObjectURL(existing);
      blobUrlRef.current[deckIdx] = null;
    }
  }, []);

  const setDeckGain = useCallback((deckIdx: 0 | 1, factor: number) => {
    const clamped = Math.max(0, Math.min(1, factor));
    deckGainLevelsRef.current[deckIdx] = clamped;
    const effective = isMutedRef.current ? 0 : volumeRef.current;

    if (webAudioRef.current) {
      const { deckGains, ctx } = webAudioRef.current;
      const gain = deckGains[deckIdx].gain;
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setValueAtTime(clamped, ctx.currentTime);
      const audio = deckIdx === 0 ? deckARef.current : deckBRef.current;
      if (audio) audio.volume = 1;
    } else {
      const audio = deckIdx === 0 ? deckARef.current : deckBRef.current;
      if (audio) audio.volume = clamped * effective;
    }
  }, []);

  const cancelCrossfade = useCallback(
    (pauseOutgoing = true) => {
      crossfadeTokenRef.current += 1;
      const cf = crossfadeRef.current;
      if (cf.timerId !== null && typeof window !== "undefined") {
        window.clearTimeout(cf.timerId);
        cf.timerId = null;
      }
      if (cf.active) {
        const otherIdx: 0 | 1 = activeDeckRef.current === 0 ? 1 : 0;
        const other = otherIdx === 0 ? deckARef.current : deckBRef.current;
        if (pauseOutgoing && other && other.src) {
          other.pause();
        }
      }
      cf.active = false;
      setDeckGain(0, 1);
      setDeckGain(1, 1);
    },
    [setDeckGain]
  );

  const syncDeckVolumes = useCallback(() => {
    const effective = isMutedRef.current ? 0 : volumeRef.current;
    if (webAudioRef.current) {
      webAudioRef.current.masterGain.gain.setTargetAtTime(
        effective,
        webAudioRef.current.ctx.currentTime,
        0.015
      );
      if (deckARef.current) deckARef.current.volume = 1;
      if (deckBRef.current) deckBRef.current.volume = 1;
    } else {
      if (deckARef.current) {
        deckARef.current.volume = deckGainLevelsRef.current[0] * effective;
      }
      if (deckBRef.current) {
        deckBRef.current.volume = deckGainLevelsRef.current[1] * effective;
      }
    }
  }, []);

  const applyDspToGraph = useCallback((graph: WebAudioGraph, next: DspSettings) => {
    const now = graph.ctx.currentTime;
    graph.filters.forEach((filter, idx) => {
      filter.gain.setTargetAtTime(next.eqBands[idx] ?? 0, now, 0.02);
    });

    if (next.normalizationEnabled) {
      graph.compressor.threshold.setTargetAtTime(-18, now, 0.02);
      graph.compressor.knee.setTargetAtTime(18, now, 0.02);
      graph.compressor.ratio.setTargetAtTime(4, now, 0.02);
      graph.compressor.attack.setTargetAtTime(0.005, now, 0.02);
      graph.compressor.release.setTargetAtTime(0.25, now, 0.02);
    } else {
      graph.compressor.threshold.setTargetAtTime(0, now, 0.02);
      graph.compressor.ratio.setTargetAtTime(1, now, 0.02);
    }
  }, []);

  const safeSeekElement = useCallback(
    (audio: HTMLAudioElement, seconds: number) => {
      if (!Number.isFinite(seconds) || seconds < 0) return;
      if (audio.readyState < 1) return;
      const hasDuration =
        Number.isFinite(audio.duration) && audio.duration > 0;
      const clamped = hasDuration
        ? Math.max(0, Math.min(seconds, Math.max(0, audio.duration - 0.15)))
        : seconds;
      try {
        audio.currentTime = clamped;
      } catch {
        // Ignore Safari/WebKit InvalidStateError if media cannot seek yet
      }
    },
    []
  );

  const clearPendingMetaSeek = useCallback(
    (deckIdx: 0 | 1) => {
      const audio = getDeck(deckIdx);
      const existing = pendingMetaHandlerRef.current[deckIdx];
      if (audio && existing) {
        audio.removeEventListener("loadedmetadata", existing);
      }
      pendingMetaHandlerRef.current[deckIdx] = null;
    },
    [getDeck]
  );

  const pauseHtmlAudioDecks = useCallback(() => {
    cancelCrossfade(true);
    for (const idx of [0, 1] as const) {
      const deck = idx === 0 ? deckARef.current : deckBRef.current;
      clearPendingMetaSeek(idx);
      if (deck) {
        deck.pause();
        if (deck.src) {
          deck.removeAttribute("src");
          deck.load();
        }
      }
      revokeDeckBlob(idx);
    }
    preloadedVideoIdRef.current = null;
  }, [cancelCrossfade, clearPendingMetaSeek, revokeDeckBlob]);

  // Lazily build Web Audio API graph (10-band EQ + DynamicsCompressorNode) strictly inside user gestures
  const ensureWebAudio = useCallback(
    (fromUserGesture = false) => {
      if (typeof window === "undefined") return;
      if (webAudioRef.current) {
        if (webAudioRef.current.ctx.state !== "running" && webAudioRef.current.ctx.state !== "closed") {
          void webAudioRef.current.ctx.resume().catch(() => {});
        }
        return;
      }

      if (!fromUserGesture) return;

      const deckA = deckARef.current;
      const deckB = deckBRef.current;
      if (!deckA || !deckB) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      try {
        const ctx = new AudioCtx();
        const sourceA = ctx.createMediaElementSource(deckA);
        const sourceB = ctx.createMediaElementSource(deckB);

        const filters = EQ_FREQUENCIES.map((freq, idx) => {
          const filter = ctx.createBiquadFilter();
          filter.type =
            idx === 0
              ? "lowshelf"
              : idx === EQ_FREQUENCIES.length - 1
                ? "highshelf"
                : "peaking";
          filter.frequency.value = freq;
          filter.Q.value = 1.15;
          filter.gain.value = dspRef.current.eqBands[idx] ?? 0;
          return filter;
        });

        const gainA = ctx.createGain();
        const gainB = ctx.createGain();
        gainA.gain.value = deckGainLevelsRef.current[0];
        gainB.gain.value = deckGainLevelsRef.current[1];

        const compressor = ctx.createDynamicsCompressor();
        const masterGain = ctx.createGain();
        masterGain.gain.value = isMutedRef.current ? 0 : volumeRef.current;

        sourceA.connect(gainA);
        sourceB.connect(gainB);
        gainA.connect(filters[0]);
        gainB.connect(filters[0]);
        for (let i = 0; i < filters.length - 1; i++) {
          filters[i].connect(filters[i + 1]);
        }
        filters[filters.length - 1].connect(compressor);
        compressor.connect(masterGain);
        masterGain.connect(ctx.destination);

        const graph: WebAudioGraph = {
          ctx,
          deckGains: [gainA, gainB],
          filters,
          compressor,
          masterGain,
        };
        applyDspToGraph(graph, dspRef.current);
        webAudioRef.current = graph;
        deckA.volume = 1;
        deckB.volume = 1;

        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
      } catch {
        // Fallback to native HTMLAudio volume when WebAudio media source is unavailable
      }
    },
    [applyDspToGraph]
  );

  useEffect(() => {
    if (webAudioRef.current) {
      applyDspToGraph(webAudioRef.current, dsp);
    }
  }, [dsp, applyDspToGraph]);

  const setEqBand = useCallback(
    (index: number, db: number) => {
      ensureWebAudio(true);
      const clamped = Math.max(-12, Math.min(12, db));
      updateStoredDsp((prev) => {
        const nextBands = [...prev.eqBands];
        nextBands[index] = clamped;
        return {
          ...prev,
          eqBands: nextBands,
          eqPreset: "custom",
        };
      });
    },
    [ensureWebAudio]
  );

  const applyEqPreset = useCallback(
    (presetId: Exclude<EqPresetId, "custom">) => {
      ensureWebAudio(true);
      const found = EQ_PRESETS.find((p) => p.id === presetId);
      if (!found) return;
      updateStoredDsp((prev) => ({
        ...prev,
        eqBands: [...found.gains],
        eqPreset: found.id,
      }));
    },
    [ensureWebAudio]
  );

  const toggleNormalization = useCallback(() => {
    ensureWebAudio(true);
    updateStoredDsp((prev) => ({
      ...prev,
      normalizationEnabled: !prev.normalizationEnabled,
    }));
  }, [ensureWebAudio]);

  const toggleAutoplay = useCallback(() => {
    updateStoredDsp((prev) => ({
      ...prev,
      isAutoplayEnabled: !prev.isAutoplayEnabled,
    }));
  }, []);

  const toggleCrossfade = useCallback(() => {
    if (crossfadeRef.current.active) cancelCrossfade();
    updateStoredDsp((prev) => ({
      ...prev,
      crossfadeEnabled: !prev.crossfadeEnabled,
    }));
  }, [cancelCrossfade]);

  const setCrossfadeSeconds = useCallback((seconds: number) => {
    const clamped = Math.max(1, Math.min(12, Math.round(seconds)));
    updateStoredDsp((prev) => ({
      ...prev,
      crossfadeEnabled: true,
      crossfadeSeconds: clamped,
    }));
  }, []);

  const buildStreamUrl = useCallback((videoId: string, refresh = false) => {
    const params = new URLSearchParams({ videoId });
    if (refresh) {
      params.set("refresh", "1");
      params.set("t", String(Date.now()));
    }
    return `/api/stream?${params.toString()}`;
  }, []);

  const getNextIndex = useCallback(
    (idx: number, list: Track[], mode: RepeatMode): number => {
      if (list.length === 0) return -1;
      if (idx + 1 < list.length) return idx + 1;
      if (mode === "all") return 0;
      return -1;
    },
    []
  );

  // Append recommendations only to the exact queue that requested them.
  const fetchRadioTracks = useCallback(async (track: Track, list: Track[], limit: number) => {
    if (isNativeTrack(track.videoId)) return;
    const params = new URLSearchParams({ videoId: track.videoId, q: track.artist + " " + track.title });
    try {
      const res = await fetch("/api/radio?" + params, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) return;
      const data = (await res.json()) as { tracks?: Track[] };
      if (queueRef.current !== list) return;
      const seen = new Set(list.map((item) => item.videoId));
      const additions: Track[] = [];
      for (const item of data.tracks ?? []) {
        if (!item.videoId || seen.has(item.videoId)) continue;
        seen.add(item.videoId);
        additions.push(item);
        if (additions.length === limit) break;
      }
      if (!additions.length) return;
      const nextQueue = [...list, ...additions];
      queueRef.current = nextQueue;
      unshuffledQueueRef.current = [...unshuffledQueueRef.current, ...additions];
      setQueue(nextQueue);
      if (currentIndexRef.current === list.length - 1) {
        warmStreamBatch(additions.slice(0, 2).map((t) => t.videoId));
      }
      return nextQueue;
    } catch {
      // The selected track and any explicit queue remain playable.
    }
  }, []);

  const extendWithRadio = useCallback((track: Track, list: Track[], limit: number) => {
    if (pendingRadio.current?.list === list) return pendingRadio.current.result;
    const result = fetchRadioTracks(track, list, limit).finally(() => {
      if (pendingRadio.current?.result === result) pendingRadio.current = null;
    });
    pendingRadio.current = { list, result };
    return result;
  }, [fetchRadioTracks]);

  const seedAutoplayIfNeeded = useCallback(async () => {
    if (!dspRef.current.isAutoplayEnabled || repeatModeRef.current !== "off") return;
    const list = queueRef.current;
    const idx = currentIndexRef.current;
    if (idx < 0 || idx !== list.length - 1 || seededQueueRef.current === list) return;
    seededQueueRef.current = list;
    await extendWithRadio(list[idx], list, 12);
  }, [extendWithRadio]);

  // Prepare one standby deck without disturbing the active track.
  const preloadNextTrack = useCallback(async () => {
    const list = queueRef.current;
    const idx = currentIndexRef.current;
    const mode = repeatModeRef.current;
    if (mode === "one" || crossfadeRef.current.active) return;

    const nextIdx = getNextIndex(idx, list, mode);
    const next = nextIdx >= 0 ? list[nextIdx] : null;
    const standbyIdx: 0 | 1 = activeDeckRef.current === 0 ? 1 : 0;
    const standby = getDeck(standbyIdx);
    if (!standby) return;

    if (!next) {
      if (standby.src) {
        standby.removeAttribute("src");
        standby.load();
      }
      revokeDeckBlob(standbyIdx);
      preloadedVideoIdRef.current = null;
      return;
    }

    if (preloadedVideoIdRef.current === next.videoId) return;
    preloadedVideoIdRef.current = next.videoId;

    // Invalidate stale standby media before the async lookup so rapid skips
    // cannot promote the previous track under the new ID.
    if (standby.src) {
      standby.removeAttribute("src");
      standby.load();
      revokeDeckBlob(standbyIdx);
    }
    const token = deckLoadTokenRef.current[standbyIdx];
    const offlineUrl = isOfflineRef.current(next.videoId)
      ? await getOfflineBlobUrl(next.videoId)
      : null;
    if (preloadedVideoIdRef.current !== next.videoId || activeDeckRef.current === standbyIdx ||
        deckLoadTokenRef.current[standbyIdx] !== token) {
      if (offlineUrl) URL.revokeObjectURL(offlineUrl);
      return;
    }

    if (offlineUrl) {
      revokeDeckBlob(standbyIdx);
      blobUrlRef.current[standbyIdx] = offlineUrl;
      standby.src = offlineUrl;
      standby.preload = "auto";
      standby.load();
      return;
    }

    // Skip server extraction pre-warming when running in serverless fallback mode
    if (isImport(next.videoId) || (!inCollection(next.videoId) && directStreamAvailableRef.current === false)) {
      return;
    }

    // The media request resolves and caches the stream itself.
    revokeDeckBlob(standbyIdx);
    standby.src = buildStreamUrl(next.videoId, false);
    standby.preload = "auto";
    standby.load();
  }, [buildStreamUrl, getDeck, getNextIndex, revokeDeckBlob]);

  // Make quick skips inexpensive for saved audio and the small built-in collection.
  // Delay speculative work until the first track is playing, and respect Data Saver.
  useEffect(() => {
    if (!isPlaying || activeEngine !== "audio" || repeatMode === "one" || crossfadeRef.current.active) return;
    const next = queue[getNextIndex(currentIndex, queue, repeatMode)];
    if (!next || preloadedVideoIdRef.current === next.videoId) return;
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (!isOfflineRef.current(next.videoId) && (!inCollection(next.videoId) || connection?.saveData)) return;
    const timer = window.setTimeout(() => {
      if (!crossfadeRef.current.active && activeEngineRef.current === "audio" &&
          queueRef.current === queue && currentIndexRef.current === currentIndex) {
        void preloadNextTrack();
      }
    }, 500);
    return () => window.clearTimeout(timer);
  }, [activeEngine, currentIndex, getNextIndex, isPlaying, preloadNextTrack, queue, repeatMode]);

  // Both automatic transitions and a manual Next use the same two decks.
  // The audio thread runs the ramps even while the UI thread is busy.
  const blendDecks = useCallback((from: 0 | 1, to: 0 | 1, duration: number) => {
    const outgoing = getDeck(from);
    if (!outgoing) return;
    const cf = crossfadeRef.current;
    const token = ++crossfadeTokenRef.current;
    cf.active = true;
    cf.fromDeck = from;
    cf.toDeck = to;
    const finalize = () => {
      if (token !== crossfadeTokenRef.current || !cf.active || activeDeckRef.current !== to) return;
      cf.timerId = null;
      cf.active = false;
      outgoing.pause();
      outgoing.removeAttribute("src");
      outgoing.load();
      revokeDeckBlob(from);
      setDeckGain(from, 1);
      setDeckGain(to, 1);
      // The outgoing deck is now available to prepare the following song.
      const list = queueRef.current;
      const next = list[getNextIndex(currentIndexRef.current, list, repeatModeRef.current)];
      if (next && (isOfflineRef.current(next.videoId) || inCollection(next.videoId))) {
        const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
        if (!saveData || isOfflineRef.current(next.videoId)) void preloadNextTrack();
      }
    };
    if (duration <= 0) {
      // The incoming deck is already playing. Allow the last audio frame to finish.
      setDeckGain(to, 1);
      // Some audio drivers report ended after the output buffer drains.
      // Releasing the element earlier can cut off the final samples.
      cf.timerId = window.setTimeout(finalize, 200);
      return;
    }
    const graph = webAudioRef.current;
    if (graph && graph.ctx.state === "running") {
      scheduleFade(graph.deckGains[from].gain, graph.deckGains[to].gain, graph.ctx.currentTime, duration);
      // The context clock stops while the browser suspends audio.
      const end = graph.ctx.currentTime + duration;
      const finishWhenAudible = () => {
        if (token !== crossfadeTokenRef.current || !cf.active) return;
        const left = end - graph.ctx.currentTime;
        if (left <= 0 || outgoing.ended) finalize();
        else cf.timerId = window.setTimeout(finishWhenAudible, Math.max(100, left * 1000));
      };
      cf.timerId = window.setTimeout(finishWhenAudible, duration * 1000 + 25);
      return;
    }
    // Native volume fallback for browsers without a running AudioContext.
    const startedAt = performance.now();
    const tick = () => {
      if (token !== crossfadeTokenRef.current || !cf.active) return;
      const elapsed = (performance.now() - startedAt) / 1000;
      if (elapsed >= duration || outgoing.ended) {
        finalize();
        return;
      }
      const [outGain, inGain] = gainsAt(elapsed / duration);
      setDeckGain(from, outGain);
      setDeckGain(to, inGain);
      cf.timerId = window.setTimeout(tick, 16);
    };
    tick();
  }, [getDeck, getNextIndex, preloadNextTrack, revokeDeckBlob, setDeckGain]);

  const safePlayAudio = useCallback(
    async (
      audio: HTMLAudioElement,
      onBlockedOrError?: (err: unknown) => void
    ) => {
      const idx = activeDeckRef.current;
      const token = deckLoadTokenRef.current[idx];
      const current = () => activeEngineRef.current === "audio" &&
        idx === activeDeckRef.current && token === deckLoadTokenRef.current[idx];
      try {
        await audio.play();
        if (!current() || audio.paused) return;
        setIsPlaying(true);
        setIsBuffering(false);
      } catch (err) {
        if (!current()) return;
        const name = err instanceof Error ? err.name : "";
        if (name === "AbortError") {
          // Rapid skip replaced the audio source; do not treat as failure
          return;
        }
        setIsPlaying(false);
        setIsBuffering(false);
        if (name === "NotAllowedError") {
          // Browser autoplay policy blocked playback cleanly without uncaught error
          return;
        }
        onBlockedOrError?.(err);
      }
    },
    []
  );

  const startYtTimer = useCallback(() => {
    stopYtTimer();
    if (typeof window === "undefined") return;
    const session = ytFallbackSessionRef.current;
    const updateFade = () => {
      if (!session || session !== ytFallbackSessionRef.current || activeEngineRef.current !== "youtube") return;
      const duration = getYtFallbackDuration();
      const position = getYtFallbackCurrentTime();
      const mode = repeatModeRef.current;
      const next = getNextIndex(currentIndexRef.current, queueRef.current, mode);
      const seconds = dspRef.current.crossfadeEnabled ? dspRef.current.crossfadeSeconds : 0;
      const gain = onlineGain(position, duration, seconds, mode !== "one" && next >= 0);
      setYtTransitionGain(gain);
      // Keep UI progress updates at 4 Hz. Only ramp the volume near an edge.
      ytFadeTimerRef.current = window.setTimeout(updateFade, gain < 1 ? 32 : 180);
    };
    updateFade();
    let prepared: string | undefined;
    ytTimerRef.current = window.setInterval(() => {
      if (activeEngineRef.current !== "youtube") {
        stopYtTimer();
        return;
      }
      const pos = getYtFallbackCurrentTime();
      const dur = getYtFallbackDuration();
      if (Number.isFinite(pos) && pos >= 0) {
        setCurrentTime(pos);
      }
      if (Number.isFinite(dur) && dur > 0) {
        setDuration(dur);
        if (dur - pos <= 18 && repeatModeRef.current !== "one") {
          const list = queueRef.current;
          const next = list[getNextIndex(currentIndexRef.current, list, repeatModeRef.current)];
          const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
          if (next && !connection?.saveData && !isNativeTrack(next.videoId) && prepared !== next.videoId) {
            prepared = next.videoId;
            prepareNextSource(next);
          }
        }
        if (dur - pos <= 18 || pos > 6) {
          void seedAutoplayIfNeeded();
        }
      } else if (pos > 6) {
        void seedAutoplayIfNeeded();
      }
    }, 250);
  }, [getNextIndex, seedAutoplayIfNeeded, stopYtTimer]);

  const activateYouTubeFallback = useCallback(
    (
      track: Track,
      options: {
        autoPlay?: boolean;
        seekTo?: number;
        targetVideoId?: string;
        attempted?: string[];
        recordHistory?: boolean;
      } = {}
    ) => {
      const {
        autoPlay = true,
        seekTo = 0,
        targetVideoId = preferredSource(track.videoId),
        attempted = [],
        recordHistory = true,
      } = options;

      deckLoadTokenRef.current[0] += 1;
      deckLoadTokenRef.current[1] += 1;
      activeEngineRef.current = "youtube";
      setActiveEngine("youtube");
      if (deckARef.current?.src || deckBRef.current?.src) pauseHtmlAudioDecks();
      ytFallbackSessionRef.current?.resolving?.abort();
      ytFallbackSessionRef.current = {
        track,
        playVideoId: targetVideoId,
        attempted: [...attempted, targetVideoId],
      };

      setStreamError(null);
      setIsBuffering(autoPlay);
      setIsPlaying(false);
      setCurrentTime(seekTo);
      setDuration(track.durationSeconds || 0);

      loadYtFallbackVideo({
        videoId: targetVideoId,
        initialGain: onlineGain(seekTo, track.durationSeconds || 0,
          dspRef.current.crossfadeEnabled ? dspRef.current.crossfadeSeconds : 0, false),
        startSeconds: seekTo,
        autoPlay,
        volume: volumeRef.current,
        muted: isMutedRef.current,
      });
      stopYtTimer();

      if (recordHistory) {
        recordPlayRef.current(track);
      }
    },
    [pauseHtmlAudioDecks, stopYtTimer]
  );

  const loadTrackOnDeck = useCallback(
    (
      track: Track,
      options: {
        autoPlay?: boolean;
        refresh?: boolean;
        seekTo?: number;
        fromGesture?: boolean;
      } = {}
    ) => {
      const {
        autoPlay = true,
        refresh = false,
        seekTo = 0,
        fromGesture = false,
      } = options;
      cancelCrossfade(true);

      if (!refresh) {
        setPlaySessionId((id) => id + 1);
        retryStateRef.current = {
          videoId: track.videoId,
          attempts: 0,
          resumeTime: seekTo,
        };
      }

      // Retry a damaged or unsupported cached Original over HTTP while online.
      const retryOnline = refresh && inCollection(track.videoId) && navigator.onLine;
      const offlineAvailable = isImport(track.videoId) ||
        (isOfflineRef.current(track.videoId) && !retryOnline);
      if (!offlineAvailable && !inCollection(track.videoId) && directStreamAvailableRef.current === false) {
        activateYouTubeFallback(track, {
          autoPlay,
          seekTo,
          recordHistory: !refresh,
        });
        return;
      }

      activeEngineRef.current = "audio";
      setActiveEngine("audio");
      stopYtTimer();
      stopYtFallback();
      ytFallbackSessionRef.current?.resolving?.abort();
      ytFallbackSessionRef.current = null;

      const activeIdx = activeDeckRef.current;
      const standbyIdx: 0 | 1 = activeIdx === 0 ? 1 : 0;
      const active = getDeck(activeIdx);
      const standby = getDeck(standbyIdx);
      if (!active) return;

      ensureWebAudio(fromGesture);
      clearPendingMetaSeek(activeIdx);
      clearPendingMetaSeek(standbyIdx);
      deckLoadTokenRef.current[standbyIdx] += 1;
      deckLoadTokenRef.current[activeIdx] += 1;
      const myLoadToken = deckLoadTokenRef.current[activeIdx];

      setDeckGain(0, 1);
      setDeckGain(1, 1);
      setStreamError(null);
      setIsBuffering(true);
      setCurrentTime(seekTo);
      setDuration(track.durationSeconds || 0);

      // Check if standby deck already preloaded this exact videoId for instant gapless swap!
      if (
        !refresh &&
        standby &&
        preloadedVideoIdRef.current === track.videoId &&
        standby.src && !standby.error && (seekTo === 0 || standby.readyState >= 2)
      ) {
        const smoothSkip = fromGesture && autoPlay && dspRef.current.crossfadeEnabled &&
          !active.paused && !active.ended && standby.readyState >= 3 && seekTo === 0 &&
          active.duration - active.currentTime > 0.4;
        if (smoothSkip) {
          setDeckGain(standbyIdx, 0);
        } else {
          active.pause();
          active.removeAttribute("src");
          active.load();
          revokeDeckBlob(activeIdx);
        }

        activeDeckRef.current = standbyIdx;
        preloadedVideoIdRef.current = null;
        syncDeckVolumes();

        if (seekTo > 0) {
          safeSeekElement(standby, seekTo);
        }
        if (smoothSkip) {
          blendDecks(activeIdx, standbyIdx, 0.32);
        }
        if (autoPlay) {
          void safePlayAudio(standby);
        }
        recordPlayRef.current(track);
        return;
      }

      preloadedVideoIdRef.current = null;
      if (standby && standby.src) {
        standby.pause();
        standby.removeAttribute("src");
        standby.load();
      }
      revokeDeckBlob(standbyIdx);

      const startPlaybackOnActive = (srcUrl: string) => {
        if (deckLoadTokenRef.current[activeIdx] !== myLoadToken) return;
        active.pause();
        active.src = srcUrl;
        active.preload = "auto";
        syncDeckVolumes();

        if (seekTo > 0) {
          const handleMeta = () => {
            clearPendingMetaSeek(activeIdx);
            if (deckLoadTokenRef.current[activeIdx] !== myLoadToken) return;
            safeSeekElement(active, seekTo);
          };
          pendingMetaHandlerRef.current[activeIdx] = handleMeta;
          active.addEventListener("loadedmetadata", handleMeta);
        }

        if (autoPlay) {
          void safePlayAudio(active);
        }
      };

      // Synchronous instant play for online tracks; stop active deck first before async Blob lookup
      if (offlineAvailable) {
        active.pause();
        active.removeAttribute("src");
        active.load();
        revokeDeckBlob(activeIdx);
        void getOfflineBlobUrl(track.videoId).then((offlineUrl) => {
          if (deckLoadTokenRef.current[activeIdx] !== myLoadToken) {
            if (offlineUrl) URL.revokeObjectURL(offlineUrl);
            return;
          }
          revokeDeckBlob(activeIdx);
          if (!offlineUrl && isImport(track.videoId)) {
            setIsBuffering(false);
            setIsPlaying(false);
            setStreamError("File missing. Import it again in Downloads.");
            return;
          }
          if (offlineUrl) {
            blobUrlRef.current[activeIdx] = offlineUrl;
          }
          startPlaybackOnActive(
            offlineUrl ?? buildStreamUrl(track.videoId, false)
          );
        });
      } else {
        revokeDeckBlob(activeIdx);
        startPlaybackOnActive(buildStreamUrl(track.videoId, refresh));
      }

      if (!refresh) {
        recordPlayRef.current(track);
      }
    },
    [
      activateYouTubeFallback,
      blendDecks,
      buildStreamUrl,
      cancelCrossfade,
      clearPendingMetaSeek,
      ensureWebAudio,
      getDeck,
      revokeDeckBlob,
      safePlayAudio,
      safeSeekElement,
      setDeckGain,
      stopYtTimer,
      syncDeckVolumes,
    ]
  );

  /** Smoothly crossfades outgoing deck out and pre-buffered next deck in over `fadeSeconds`. */
  const startDeckCrossfade = useCallback(
    async (
      fromDeckIdx: 0 | 1,
      fromAudio: HTMLAudioElement,
      nextTrackObj: Track,
      nextIdx: number,
      fadeSeconds: number
    ) => {
      if (crossfadeRef.current.active) return;
      const toDeckIdx: 0 | 1 = fromDeckIdx === 0 ? 1 : 0;
      const toAudio = getDeck(toDeckIdx);
      if (!toAudio || !toAudio.src || toAudio.readyState < 2) return;

      ensureWebAudio(false);
      const selectedTrack = queueRef.current[currentIndexRef.current];
      const myToken = crossfadeTokenRef.current + 1;
      crossfadeTokenRef.current = myToken;
      const cf = crossfadeRef.current;
      cf.active = true;
      cf.timerId = null;
      cf.fromDeck = fromDeckIdx;
      cf.toDeck = toDeckIdx;

      setDeckGain(fromDeckIdx, 1);
      setDeckGain(toDeckIdx, fadeSeconds > 0 ? 0 : 1);
      if (toAudio.currentTime > 0) safeSeekElement(toAudio, 0);

      try {
        await toAudio.play();
      } catch {
        // Abort crossfade gracefully while keeping outgoing deck active and intact
        if (crossfadeTokenRef.current === myToken) {
          crossfadeRef.current.active = false;
          toAudio.pause();
          setDeckGain(fromDeckIdx, 1);
          setDeckGain(toDeckIdx, 1);
        }
        return;
      }

      if (
        crossfadeTokenRef.current !== myToken ||
        !crossfadeRef.current.active
      ) {
        // A manual skip may have promoted this very deck while play() settled.
        if (activeDeckRef.current !== toDeckIdx) toAudio.pause();
        return;
      }

      if (queueRef.current[currentIndexRef.current] !== selectedTrack ||
          queueRef.current[nextIdx]?.videoId !== nextTrackObj.videoId ||
          preloadedVideoIdRef.current !== nextTrackObj.videoId || repeatModeRef.current === "one") {
        cancelCrossfade();
        return;
      }

      // Commit UI & active deck state only after standby deck playback starts
      activeDeckRef.current = toDeckIdx;
      currentIndexRef.current = nextIdx;
      preloadedVideoIdRef.current = null;
      retryStateRef.current = {
        videoId: nextTrackObj.videoId,
        attempts: 0,
        resumeTime: 0,
      };
      setCurrentIndex(nextIdx);
      setCurrentTime(toAudio.currentTime);
      setDuration(nextTrackObj.durationSeconds || 0);
      setIsPlaying(true);
      setIsBuffering(false);
      setPlaySessionId((id) => id + 1);
      recordPlayRef.current(nextTrackObj);

      const left = Math.max(0, fromAudio.duration - fromAudio.currentTime);
      blendDecks(fromDeckIdx, toDeckIdx, Math.min(left, fadeSeconds));
    },
    [blendDecks, cancelCrossfade, ensureWebAudio, getDeck, safeSeekElement, setDeckGain]
  );

  const playQueue = useCallback(
    (tracks: Track[], startIndex = 0) => {
      if (!tracks.length) return;
      ensureWebAudio(true);
      const safeIdx = Math.max(0, Math.min(startIndex, tracks.length - 1));
      seededQueueRef.current = null;
      unshuffledQueueRef.current = tracks;

      let nextQueue = tracks;
      let nextIdx = safeIdx;
      if (isShuffledRef.current) {
        nextQueue = shuffleTracks(tracks, safeIdx);
        nextIdx = 0;
      }

      queueRef.current = nextQueue;
      currentIndexRef.current = nextIdx;
      setQueue(nextQueue);
      setCurrentIndex(nextIdx);

      loadTrackOnDeck(nextQueue[nextIdx], { autoPlay: true, fromGesture: true });

      const upcomingIds = nextQueue
        .slice(nextIdx + 1, nextIdx + 3)
        .map((t) => t.videoId);
      if (upcomingIds.length > 0) {
        warmStreamBatch(upcomingIds);
      }
    },
    [ensureWebAudio, loadTrackOnDeck]
  );

  const playRadio = useCallback((seed: Track, remaining: Track[] = []) => {
    // Start inside the click gesture, then fetch the rest of the station.
    playQueue([seed, ...remaining]);
    const list = queueRef.current;
    seededQueueRef.current = list;
    void extendWithRadio(seed, list, remaining.length ? 12 : 50);
  }, [playQueue, extendWithRadio]);

  const playTrack = useCallback(
    (track: Track, newQueue?: Track[], startIndex?: number) => {
      ensureWebAudio(true);
      if (newQueue && newQueue.length > 0) {
        const idx = startIndex !== undefined && newQueue[startIndex]?.videoId === track.videoId
          ? startIndex
          : newQueue.findIndex(t => t.videoId === track.videoId);
        // The selected top result can be absent from the filtered list.
        if (idx < 0) playQueue([track, ...newQueue]);
        else playQueue(newQueue, idx);
        return;
      }

      const existingIdx = queueRef.current.findIndex(
        (t) => t.videoId === track.videoId
      );
      if (existingIdx >= 0) {
        currentIndexRef.current = existingIdx;
        setCurrentIndex(existingIdx);
        loadTrackOnDeck(queueRef.current[existingIdx], {
          autoPlay: true,
          fromGesture: true,
        });
        return;
      }

      const currentList = queueRef.current;
      const curIdx = currentIndexRef.current;
      const updated =
        curIdx >= 0
          ? [
              ...currentList.slice(0, curIdx + 1),
              track,
              ...currentList.slice(curIdx + 1),
            ]
          : [track];
      const nextIdx = curIdx >= 0 ? curIdx + 1 : 0;

      unshuffledQueueRef.current = unshuffledQueueRef.current.length
        ? [...unshuffledQueueRef.current, track]
        : [track];
      queueRef.current = updated;
      currentIndexRef.current = nextIdx;
      setQueue(updated);
      setCurrentIndex(nextIdx);
      loadTrackOnDeck(track, { autoPlay: true, fromGesture: true });
    },
    [ensureWebAudio, loadTrackOnDeck, playQueue]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) return;
    ensureWebAudio(true);

    if (activeEngineRef.current === "youtube") {
      if (isPlaying || isBuffering || getYtFallbackState() === YT_STATE.PLAYING) {
        pauseYtFallback();
        if (ytFallbackSessionRef.current?.resolving) {
          ytFallbackSessionRef.current.resolving.abort();
          ytFallbackSessionRef.current = null;
        }
        setIsPlaying(false);
        setIsBuffering(false);
      } else if (!ytFallbackSessionRef.current || streamError) {
        activateYouTubeFallback(currentTrack, {
          autoPlay: true,
          seekTo: getActiveCurrentTime(),
          recordHistory: false,
        });
      } else {
        setIsBuffering(true);
        playYtFallback();
      }
      return;
    }

    const active = getActiveDeck();
    if (!active) return;

    if (isBuffering && active.paused && !streamError) {
      // Cancel an in-flight offline lookup or delayed retry before it can autoplay.
      deckLoadTokenRef.current[activeDeckRef.current] += 1;
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }
    if (active.paused) {
      if (!active.src) {
        loadTrackOnDeck(currentTrack, {
          autoPlay: true,
          seekTo: active.currentTime || 0,
          fromGesture: true,
        });
        return;
      }
      void safePlayAudio(active, () => {
        loadTrackOnDeck(currentTrack, {
          autoPlay: true,
          refresh: true,
          seekTo: active.currentTime || 0,
          fromGesture: true,
        });
      });
    } else {
      cancelCrossfade(true);
      deckARef.current?.pause();
      deckBRef.current?.pause();
      setIsPlaying(false);
      setIsBuffering(false);
    }
  }, [
    activateYouTubeFallback,
    cancelCrossfade,
    currentTrack,
    ensureWebAudio,
    getActiveCurrentTime,
    getActiveDeck,
    isBuffering,
    isPlaying,
    streamError,
    loadTrackOnDeck,
    safePlayAudio,
  ]);

  const nextTrack = useCallback(() => {
    ensureWebAudio(true);
    const list = queueRef.current;
    const idx = currentIndexRef.current;
    if (!list.length) return;

    if (repeatModeRef.current === "one") {
      if (activeEngineRef.current === "youtube") {
        seekYtFallback(0);
        setCurrentTime(0);
        setIsBuffering(true);
        playYtFallback();
        return;
      }
      const active = getActiveDeck();
      if (active) {
        safeSeekElement(active, 0);
        setCurrentTime(0);
        void safePlayAudio(active);
      }
      return;
    }

    const nextIdx = getNextIndex(idx, list, repeatModeRef.current);
    if (nextIdx < 0) {
      if (activeEngineRef.current === "youtube") {
        pauseYtFallback();
      } else {
        cancelCrossfade(true);
        const active = getActiveDeck();
        if (active) active.pause();
      }
      setIsPlaying(false);
      setIsBuffering(false);
      return;
    }

    currentIndexRef.current = nextIdx;
    setCurrentIndex(nextIdx);
    loadTrackOnDeck(list[nextIdx], { autoPlay: true, fromGesture: true });
  }, [
    cancelCrossfade,
    ensureWebAudio,
    getActiveDeck,
    getNextIndex,
    loadTrackOnDeck,
    safePlayAudio,
    safeSeekElement,
  ]);

  const previousTrack = useCallback(() => {
    ensureWebAudio(true);
    const list = queueRef.current;
    const idx = currentIndexRef.current;
    if (!list.length || idx < 0) return;

    if (getActiveCurrentTime() > 3) {
      if (activeEngineRef.current === "youtube") {
        seekYtFallback(0);
      } else {
        if (crossfadeRef.current.active) cancelCrossfade();
        const active = getActiveDeck();
        if (active) safeSeekElement(active, 0);
      }
      setCurrentTime(0);
      return;
    }

    let prevIdx = idx - 1;
    if (prevIdx < 0) {
      prevIdx = repeatModeRef.current === "all" ? list.length - 1 : 0;
    }
    currentIndexRef.current = prevIdx;
    setCurrentIndex(prevIdx);
    loadTrackOnDeck(list[prevIdx], { autoPlay: true, fromGesture: true });
  }, [
    cancelCrossfade,
    ensureWebAudio,
    getActiveCurrentTime,
    getActiveDeck,
    loadTrackOnDeck,
    safeSeekElement,
  ]);

  const seek = useCallback(
    (seconds: number) => {
      ensureWebAudio(true);
      if (!Number.isFinite(seconds)) return;
      if (activeEngineRef.current === "youtube") {
        const ytDur = getYtFallbackDuration();
        const maxDur =
          ytDur > 0 ? ytDur : duration > 0 ? duration : seconds;
        const clamped = Math.max(0, Math.min(seconds, maxDur));
        seekYtFallback(clamped);
        setCurrentTime(clamped);
        return;
      }
      const active = getActiveDeck();
      if (!active) return;
      if (crossfadeRef.current.active) cancelCrossfade();
      const maxDur =
        Number.isFinite(active.duration) && active.duration > 0
          ? active.duration
          : duration > 0
            ? duration
            : seconds;
      const clamped = Math.max(0, Math.min(seconds, maxDur));
      safeSeekElement(active, clamped);
      setCurrentTime(clamped);
    },
    [cancelCrossfade, duration, ensureWebAudio, getActiveDeck, safeSeekElement]
  );

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(1, vol));
      volumeRef.current = clamped;
      setVolumeState(clamped);
      if (clamped > 0 && isMutedRef.current) {
        isMutedRef.current = false;
        setIsMuted(false);
      }
      syncDeckVolumes();
      setYtFallbackVolume(clamped, isMutedRef.current);
    },
    [syncDeckVolumes]
  );

  const toggleMute = useCallback(() => {
    const next = !(isMutedRef.current || volumeRef.current === 0);
    if (!next && volumeRef.current === 0) {
      volumeRef.current = 0.85;
      setVolumeState(0.85);
    }
    isMutedRef.current = next;
    setIsMuted(next);
    syncDeckVolumes();
    setYtFallbackVolume(volumeRef.current, next);
  }, [syncDeckVolumes]);

  const toggleShuffle = useCallback(() => {
    const next = !isShuffledRef.current;
    isShuffledRef.current = next;
    setIsShuffled(next);

    const list = queueRef.current;
    const idx = currentIndexRef.current;
    const activeTrack = idx >= 0 ? list[idx] : null;

    if (next) {
      const shuffled = shuffleTracks(list, idx >= 0 ? idx : 0);
      queueRef.current = shuffled;
      const nextIdx = activeTrack ? 0 : -1;
      currentIndexRef.current = nextIdx;
      setQueue(shuffled);
      setCurrentIndex(nextIdx);
    } else if (unshuffledQueueRef.current.length > 0) {
      const restored = [...unshuffledQueueRef.current];
      const restoredIdx = activeTrack
        ? Math.max(
            0,
            restored.findIndex((t) => t.videoId === activeTrack.videoId)
          )
        : -1;
      queueRef.current = restored;
      currentIndexRef.current = restoredIdx;
      setQueue(restored);
      setCurrentIndex(restoredIdx);
    }
    preloadedVideoIdRef.current = null;
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => {
      if (prev === "off") return "all";
      if (prev === "all") return "one";
      return "off";
    });
  }, []);

  const addToQueue = useCallback(
    (track: Track) => {
      ensureWebAudio(true);
      unshuffledQueueRef.current = [...unshuffledQueueRef.current, track];
      const prev = queueRef.current;
      if (prev.length === 0) {
        queueRef.current = [track];
        currentIndexRef.current = 0;
        setQueue([track]);
        setCurrentIndex(0);
        loadTrackOnDeck(track, { autoPlay: true, fromGesture: true });
        return;
      }
      const next = [...prev, track];
      queueRef.current = next;
      setQueue(next);
    },
    [ensureWebAudio, loadTrackOnDeck]
  );

  const playNextInQueue = useCallback(
    (track: Track) => {
      ensureWebAudio(true);
      unshuffledQueueRef.current = [...unshuffledQueueRef.current, track];
      const prev = queueRef.current;
      const curIdx = currentIndexRef.current;
      if (prev.length === 0 || curIdx < 0) {
        queueRef.current = [track];
        currentIndexRef.current = 0;
        setQueue([track]);
        setCurrentIndex(0);
        loadTrackOnDeck(track, { autoPlay: true, fromGesture: true });
        return;
      }
      const insertAt = curIdx + 1;
      const next = [...prev.slice(0, insertAt), track, ...prev.slice(insertAt)];
      queueRef.current = next;
      preloadedVideoIdRef.current = null;
      setQueue(next);
    },
    [ensureWebAudio, loadTrackOnDeck]
  );

  const reorderUpcoming = useCallback(
    (fromUpNextIdx: number, toUpNextIdx: number) => {
      const prev = queueRef.current;
      const baseIdx = currentIndexRef.current + 1;
      const fromIdx = baseIdx + fromUpNextIdx;
      const toIdx = baseIdx + toUpNextIdx;
      if (
        fromIdx < baseIdx ||
        toIdx < baseIdx ||
        fromIdx >= prev.length ||
        toIdx >= prev.length ||
        fromIdx === toIdx
      ) {
        return;
      }
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      queueRef.current = copy;
      if (!isShuffledRef.current) {
        unshuffledQueueRef.current = copy;
      }
      preloadedVideoIdRef.current = null;
      setQueue(copy);
    },
    []
  );

  const setUpcomingTracks = useCallback((nextUpcoming: Track[]) => {
    const prev = queueRef.current;
    const idx = currentIndexRef.current;
    const head = idx >= 0 ? prev.slice(0, idx + 1) : [];
    const merged = [...head, ...nextUpcoming];
    queueRef.current = merged;
    if (!isShuffledRef.current) {
      unshuffledQueueRef.current = merged;
    }
    preloadedVideoIdRef.current = null;
    setQueue(merged);
  }, []);

  const removeUpcomingAt = useCallback((upNextIdx: number) => {
    const prev = queueRef.current;
    const targetIdx = currentIndexRef.current + 1 + upNextIdx;
    if (targetIdx <= currentIndexRef.current || targetIdx >= prev.length) {
      return;
    }
    const removedTrack = prev[targetIdx];
    const next = prev.filter((_, idx) => idx !== targetIdx);
    queueRef.current = next;
    if (!isShuffledRef.current) {
      unshuffledQueueRef.current = next;
    } else if (removedTrack) {
      const removeAt = unshuffledQueueRef.current.findIndex(
        (t) => t.videoId === removedTrack.videoId
      );
      if (removeAt >= 0) {
        unshuffledQueueRef.current = unshuffledQueueRef.current.filter(
          (_, i) => i !== removeAt
        );
      }
    }
    preloadedVideoIdRef.current = null;
    setQueue(next);
  }, []);

  const jumpToQueueIndex = useCallback(
    (queueIdx: number) => {
      ensureWebAudio(true);
      const list = queueRef.current;
      if (queueIdx < 0 || queueIdx >= list.length) return;
      currentIndexRef.current = queueIdx;
      setCurrentIndex(queueIdx);
      loadTrackOnDeck(list[queueIdx], { autoPlay: true, fromGesture: true });
    },
    [ensureWebAudio, loadTrackOnDeck]
  );

  const clearUpcoming = useCallback(() => {
    const prev = queueRef.current;
    const sliced =
      currentIndexRef.current < 0
        ? []
        : prev.slice(0, currentIndexRef.current + 1);
    const removedIds = new Set(
      prev.slice(currentIndexRef.current + 1).map((t) => t.videoId)
    );
    queueRef.current = sliced;
    if (!isShuffledRef.current) {
      unshuffledQueueRef.current = sliced;
    } else {
      unshuffledQueueRef.current = unshuffledQueueRef.current.filter(
        (t) => !removedIds.has(t.videoId)
      );
    }
    preloadedVideoIdRef.current = null;
    setQueue(sliced);
  }, []);

  const refreshCurrentStream = useCallback(() => {
    if (!currentTrack) return;
    ensureWebAudio(true);
    const resumeAt = getActiveCurrentTime();
    const offlineAvailable = isOfflineRef.current(currentTrack.videoId);
    const useDirectStream =
      offlineAvailable || directStreamAvailableRef.current !== false;
    loadTrackOnDeck(currentTrack, {
      autoPlay: true,
      refresh: useDirectStream,
      seekTo: resumeAt,
      fromGesture: true,
    });
  }, [currentTrack, ensureWebAudio, getActiveCurrentTime, loadTrackOnDeck]);

  const advanceAfterTrackEnd = useCallback(() => {
    const list = queueRef.current;
    const idx = currentIndexRef.current;
    const mode = repeatModeRef.current;

    if (mode === "one") {
      if (activeEngineRef.current === "youtube") {
        seekYtFallback(0);
        setCurrentTime(0);
        setIsBuffering(true);
        playYtFallback();
        return;
      }
      const active = getActiveDeck();
      if (active) {
        safeSeekElement(active, 0);
        setCurrentTime(0);
        void safePlayAudio(active);
      }
      return;
    }

    const nextIdx = getNextIndex(idx, list, mode);
    if (nextIdx >= 0) {
      currentIndexRef.current = nextIdx;
      setCurrentIndex(nextIdx);
      loadTrackOnDeck(list[nextIdx], { autoPlay: true });
      return;
    }

    if (dspRef.current.isAutoplayEnabled && list[idx]) {
      void extendWithRadio(list[idx], list, 12).then((extended) => {
        if (currentIndexRef.current !== idx || queueRef.current !== (extended ?? list)) return;
        if (extended && dspRef.current.isAutoplayEnabled) {
          currentIndexRef.current = idx + 1;
          setCurrentIndex(idx + 1);
          loadTrackOnDeck(extended[idx + 1], { autoPlay: true });
        } else {
          setIsPlaying(false);
          setIsBuffering(false);
        }
      });
      return;
    }

    setIsPlaying(false);
    setIsBuffering(false);
  }, [
    extendWithRadio,
    getActiveDeck,
    getNextIndex,
    loadTrackOnDeck,
    safePlayAudio,
    safeSeekElement,
  ]);

  const engineHandlersRef = useRef<{
    getDeck: (idx: 0 | 1) => HTMLAudioElement | null;
    getNextIndex: (idx: number, list: Track[], mode: RepeatMode) => number;
    loadTrackOnDeck: typeof loadTrackOnDeck;
    activateYouTubeFallback: typeof activateYouTubeFallback;
    advanceAfterTrackEnd: typeof advanceAfterTrackEnd;
    preloadNextTrack: () => Promise<void>;
    seedAutoplayIfNeeded: () => Promise<void>;
    startDeckCrossfade: typeof startDeckCrossfade;
    safePlayAudio: typeof safePlayAudio;
    safeSeekElement: typeof safeSeekElement;
    cancelCrossfade: typeof cancelCrossfade;
    syncDeckVolumes: typeof syncDeckVolumes;
    revokeDeckBlob: typeof revokeDeckBlob;
    clearPendingMetaSeek: typeof clearPendingMetaSeek;
    stopYtTimer: typeof stopYtTimer;
  } | null>(null);

  useEffect(() => {
    engineHandlersRef.current = {
      getDeck,
      getNextIndex,
      loadTrackOnDeck,
      activateYouTubeFallback,
      advanceAfterTrackEnd,
      preloadNextTrack,
      seedAutoplayIfNeeded,
      startDeckCrossfade,
      safePlayAudio,
      safeSeekElement,
      cancelCrossfade,
      syncDeckVolumes,
      revokeDeckBlob,
      clearPendingMetaSeek,
      stopYtTimer,
    };
  }, [
    getDeck,
    getNextIndex,
    loadTrackOnDeck,
    activateYouTubeFallback,
    advanceAfterTrackEnd,
    preloadNextTrack,
    seedAutoplayIfNeeded,
    startDeckCrossfade,
    safePlayAudio,
    safeSeekElement,
    cancelCrossfade,
    syncDeckVolumes,
    revokeDeckBlob,
    clearPendingMetaSeek,
    stopYtTimer,
  ]);

  // Detect whether server extraction is available; pre-warm YouTube IFrame fallback on serverless deploys
  useEffect(() => {
    let cancelled = false;
    void getStreamCapabilities().then((caps) => {
      if (cancelled) return;
      directStreamAvailableRef.current = caps.directStreamAvailable;
      if (!caps.directStreamAvailable) {
        warmYtFallbackPlayer();
      }
    });

    const unsubscribeYt = subscribeYtFallbackEvents({
      onStateChange: (state) => {
        if (activeEngineRef.current !== "youtube") return;
        const handlers = engineHandlersRef.current;
        if (state === YT_STATE.PLAYING) {
          const session = ytFallbackSessionRef.current;
          if (session) confirmSource(session.track.videoId, session.playVideoId);
          startYtTimer();
          setIsPlaying(true);
          setIsBuffering(false);
          setStreamError(null);
          const ytDur = getYtFallbackDuration();
          if (ytDur > 0) {
            setDuration(ytDur);
          }
        } else if (state === YT_STATE.BUFFERING) {
          stopYtTimer();
          setIsBuffering(true);
        } else if (state === YT_STATE.PAUSED || state === YT_STATE.CUED) {
          stopYtTimer();
          setIsPlaying(false);
          setIsBuffering(false);
        } else if (state === YT_STATE.ENDED) {
          stopYtTimer();
          setIsPlaying(false);
          setIsBuffering(false);
          handlers?.advanceAfterTrackEnd();
        }
      },
      onError: (errorCode) => {
        if (activeEngineRef.current !== "youtube") return;
        stopYtTimer();
        const session = ytFallbackSessionRef.current;
        if (session && session.attempted.length < 4 && [101, 150, 100, 2].includes(errorCode)) {
          const resolving = new AbortController();
          const attempt = { ...session, resolving };
          setIsBuffering(true);
          ytFallbackSessionRef.current = attempt;
          void nextSource(session.track, session.attempted, resolving.signal)
            .then(id => {
              if (resolving.signal.aborted || ytFallbackSessionRef.current !== attempt) return;
              if (!id) {
                setIsBuffering(false);
                setIsPlaying(false);
                setStreamError("No playable version available. Try another track.");
                return;
              }
              engineHandlersRef.current?.activateYouTubeFallback(session.track, {
                targetVideoId: id,
                attempted: session.attempted,
                recordHistory: false,
              });
            })
            .catch(() => {
              if (resolving.signal.aborted || ytFallbackSessionRef.current !== attempt) return;
              setIsBuffering(false);
              setIsPlaying(false);
              setStreamError("Unable to load this song. Tap retry.");
            });
          return;
        }

        setIsBuffering(false);
        setIsPlaying(false);
        setStreamError(
          "Audio stream unavailable — click retry to refresh source."
        );
      },
    });

    return () => {
      cancelled = true;
      ytFallbackSessionRef.current?.resolving?.abort();
      unsubscribeYt();
      stopYtTimer();
    };
  }, [startYtTimer, stopYtTimer]);

  // Mount dual HTML5 <audio> decks once and clean up strictly on provider unmount
  useEffect(() => {
    const deckA = new Audio();
    const deckB = new Audio();
    deckA.preload = "auto";
    deckB.preload = "auto";
    deckARef.current = deckA;
    deckBRef.current = deckB;
    engineHandlersRef.current?.syncDeckVolumes();

    const attachEvents = (deckIdx: 0 | 1, audio: HTMLAudioElement) => {
      const isThisActive = () => activeEngineRef.current === "audio" && activeDeckRef.current === deckIdx;

      // timeupdate events can be hundreds of milliseconds apart. Set one
      // deadline near the boundary, then recheck the actual media position.
      let boundaryTimer: number | undefined;
      const disarmTransition = () => {
        window.clearTimeout(boundaryTimer);
        boundaryTimer = undefined;
      };
      const armTransition = () => {
        disarmTransition();
        if (!isThisActive() || audio.paused || audio.seeking || audio.ended ||
            audio.readyState < 2 || !Number.isFinite(audio.duration) ||
            repeatModeRef.current === "one" || crossfadeRef.current.active) return;
        const handlers = engineHandlersRef.current;
        if (!handlers) return;
        const list = queueRef.current;
        const nextIdx = handlers.getNextIndex(currentIndexRef.current, list, repeatModeRef.current);
        const next = list[nextIdx];
        const standby = handlers.getDeck(deckIdx === 0 ? 1 : 0);
        if (!next || !standby || standby.error || standby.readyState < 2 ||
            preloadedVideoIdRef.current !== next.videoId) return;
        const remaining = audio.duration - audio.currentTime;
        const fade = dspRef.current.crossfadeEnabled && standby.readyState >= 3
          ? overlapSeconds(dspRef.current.crossfadeSeconds, audio.duration, standby.duration)
          : 0;
        // Start a buffered, non-fading deck one audio frame before the end.
        // Keep the outgoing deck alive until its final samples have played.
        const delay = (remaining - (fade || 0.012)) / audio.playbackRate;
        if (delay > 1.5 || remaining <= 0) return;
        if (delay > 0.004) {
          boundaryTimer = window.setTimeout(armTransition, Math.max(8, delay * 1000));
          return;
        }
        void handlers.startDeckCrossfade(deckIdx, audio, next, nextIdx, Math.min(remaining, fade));
      };

      const onTimeUpdate = () => {
        if (!isThisActive()) return;
        const handlers = engineHandlersRef.current;
        if (!handlers) return;
        setCurrentTime(audio.currentTime || 0);
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
          const remaining = audio.duration - audio.currentTime;
          const fadeSec = dspRef.current.crossfadeEnabled
            ? dspRef.current.crossfadeSeconds
            : 0;
          const preloadWindow = Math.max(15, fadeSec + 10);

          // Early Autoplay seeding & standby pre-buffering
          if (remaining <= preloadWindow || audio.currentTime > 6) {
            void handlers.seedAutoplayIfNeeded();
          }
          if (remaining <= preloadWindow) {
            void handlers.preloadNextTrack();
            armTransition();
          }
        }
      };

      const onDurationChange = () => {
        if (!isThisActive()) return;
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setDuration(audio.duration);
        }
      };

      let stallTimer: number | undefined;
      const clearStall = () => {
        window.clearTimeout(stallTimer);
        stallTimer = undefined;
      };

      const onPlaying = () => {
        clearStall();
        if (!isThisActive() || audio.paused) return;
        setIsPlaying(true);
        setIsBuffering(false);
        setStreamError(null);
      };

      const onPause = () => {
        if (!isThisActive() || !audio.paused) return;
        disarmTransition();
        clearStall();
        if (!audio.ended) {
          setIsPlaying(false);
        }
      };

      const watchDeck = () => {
        if (!isThisActive() || audio.paused) return;
        const track = queueRef.current[currentIndexRef.current];
        if (!track) return;
        const token = deckLoadTokenRef.current[deckIdx];
        const position = audio.currentTime;
        const onlineStream = !isNativeTrack(track.videoId) && !isOfflineRef.current(track.videoId);
        clearStall();
        stallTimer = window.setTimeout(() => {
          if (!isThisActive() || audio.paused || audio.ended ||
              deckLoadTokenRef.current[deckIdx] !== token || audio.currentTime > position + 0.15) return;
          // A direct server can accept a request but never deliver playable audio.
          // Switch engines instead of retrying that same slow endpoint.
          if (onlineStream) {
            engineHandlersRef.current?.activateYouTubeFallback(track, {
              autoPlay: true,
              seekTo: audio.currentTime || retryStateRef.current.resumeTime,
              recordHistory: false,
            });
          } else {
            onError();
          }
        }, onlineStream ? 4000 : 9000);
      };

      const onWaiting = () => {
        if (!isThisActive() || audio.paused) return;
        disarmTransition();
        setIsBuffering(true);
        watchDeck();
      };

      const onCanPlay = () => {
        if (!isThisActive()) return;
        setIsBuffering(false);
      };

      const onEnded = () => {
        if (!isThisActive() || !audio.ended) return;
        engineHandlersRef.current?.advanceAfterTrackEnd();
      };

      const onError = () => {
        clearStall();
        if (!isThisActive()) return;
        const failedToken = deckLoadTokenRef.current[deckIdx];
        const wasPaused = audio.paused;
        const list = queueRef.current;
        const idx = currentIndexRef.current;
        const track = idx >= 0 ? list[idx] : null;
        if (!track) return;

        const retry = retryStateRef.current;
        if (retry.videoId === track.videoId && retry.attempts < 1) {
          const nextAttempt = retry.attempts + 1;
          const savedPosition = audio.currentTime || retry.resumeTime || 0;
          retryStateRef.current = {
            videoId: track.videoId,
            attempts: nextAttempt,
            resumeTime: savedPosition,
          };
          setIsBuffering(true);
          window.setTimeout(() => {
            if (
              isThisActive() && (wasPaused || !audio.paused) && deckLoadTokenRef.current[deckIdx] === failedToken &&
              currentIndexRef.current === idx &&
              queueRef.current[idx]?.videoId === track.videoId
            ) {
              engineHandlersRef.current?.loadTrackOnDeck(track, {
                autoPlay: true,
                refresh: true,
                seekTo: savedPosition,
              });
            }
          }, 350);
          return;
        }

        // Seamless automatic failover to client-side YouTube IFrame Player if direct stream failed
        if (!isNativeTrack(track.videoId) && !isOfflineRef.current(track.videoId)) {
          warmYtFallbackPlayer();
          engineHandlersRef.current?.activateYouTubeFallback(track, {
            autoPlay: true,
            seekTo: audio.currentTime || retry.resumeTime || 0,
            recordHistory: false,
          });
          return;
        }

        setIsBuffering(false);
        setIsPlaying(false);
        setStreamError(
          "Audio stream unavailable — click retry to refresh source."
        );
      };

      audio.addEventListener("seeking", disarmTransition);
      audio.addEventListener("seeked", armTransition);
      audio.addEventListener("playing", armTransition);
      audio.addEventListener("timeupdate", onTimeUpdate);
      audio.addEventListener("durationchange", onDurationChange);
      audio.addEventListener("play", watchDeck);
      audio.addEventListener("playing", onPlaying);
      audio.addEventListener("pause", onPause);
      audio.addEventListener("waiting", onWaiting);
      audio.addEventListener("canplay", onCanPlay);
      audio.addEventListener("ended", onEnded);
      audio.addEventListener("error", onError);

      return () => {
        clearStall();
        disarmTransition();
        audio.removeEventListener("seeking", disarmTransition);
        audio.removeEventListener("seeked", armTransition);
        audio.removeEventListener("playing", armTransition);
        audio.removeEventListener("timeupdate", onTimeUpdate);
        audio.removeEventListener("durationchange", onDurationChange);
        audio.removeEventListener("play", watchDeck);
        audio.removeEventListener("playing", onPlaying);
        audio.removeEventListener("pause", onPause);
        audio.removeEventListener("waiting", onWaiting);
        audio.removeEventListener("canplay", onCanPlay);
        audio.removeEventListener("ended", onEnded);
        audio.removeEventListener("error", onError);
      };
    };

    const cleanupA = attachEvents(0, deckA);
    const cleanupB = attachEvents(1, deckB);
    const pendingMetaRefSnapshot = pendingMetaHandlerRef.current;
    const blobRefSnapshot = blobUrlRef.current;
    const crossfadeStateSnapshot = crossfadeRef.current;

    return () => {
      if (crossfadeStateSnapshot.timerId !== null) {
        window.clearTimeout(crossfadeStateSnapshot.timerId);
        crossfadeStateSnapshot.timerId = null;
      }
      crossfadeStateSnapshot.active = false;
      cleanupA();
      cleanupB();
      if (pendingMetaRefSnapshot[0]) {
        deckA.removeEventListener("loadedmetadata", pendingMetaRefSnapshot[0]);
        pendingMetaRefSnapshot[0] = null;
      }
      if (pendingMetaRefSnapshot[1]) {
        deckB.removeEventListener("loadedmetadata", pendingMetaRefSnapshot[1]);
        pendingMetaRefSnapshot[1] = null;
      }
      deckA.pause();
      deckB.pause();
      deckA.removeAttribute("src");
      deckB.removeAttribute("src");
      engineHandlersRef.current?.stopYtTimer();
      stopYtFallback();
      for (const idx of [0, 1] as const) {
        const u = blobRefSnapshot[idx];
        if (u) {
          URL.revokeObjectURL(u);
          blobRefSnapshot[idx] = null;
        }
      }
      if (webAudioRef.current) {
        void webAudioRef.current.ctx.close().catch(() => {});
        webAudioRef.current = null;
      }
    };
  }, []);

  // Broadcast `playback-activity` once a track actively plays > 3 seconds
  useEffect(() => {
    if (!currentTrack || playSessionId === 0) return;

    if (qualifiedPlayRef.current.sessionId !== playSessionId) {
      qualifiedPlayRef.current = {
        sessionId: playSessionId,
        remainingMs: 3100,
        fired: false,
      };
    }

    if (!isPlaying || qualifiedPlayRef.current.fired) {
      return;
    }

    const startedAt = Date.now();
    const waitMs = Math.max(50, qualifiedPlayRef.current.remainingMs);
    const activeTrack = currentTrack;

    const timerId = window.setTimeout(() => {
      if (qualifiedPlayRef.current.sessionId !== playSessionId) return;
      if (qualifiedPlayRef.current.fired) return;
      qualifiedPlayRef.current.fired = true;
      qualifiedPlayRef.current.remainingMs = 0;
      broadcastPlaybackActivity({ kind: "song", track: activeTrack });
    }, waitMs);

    return () => {
      window.clearTimeout(timerId);
      if (
        qualifiedPlayRef.current.sessionId === playSessionId &&
        !qualifiedPlayRef.current.fired
      ) {
        const elapsed = Date.now() - startedAt;
        qualifiedPlayRef.current.remainingMs = Math.max(
          0,
          qualifiedPlayRef.current.remainingMs - elapsed
        );
      }
    };
  }, [currentTrack, isPlaying, playSessionId]);

  // Extract vibrant album cover colors dynamically via /api/colors
  const currentThumb = currentTrack?.thumbnailHigh || currentTrack?.thumbnail;
  useEffect(() => {
    if (!currentThumb || currentThumb.startsWith("/")) return;

    let cancelled = false;
    const high = upgradeArtworkUrl(currentThumb, 512);
    fetch(`/api/colors?url=${encodeURIComponent(high)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { palette?: PaletteColors } | null) => {
        if (!cancelled && data?.palette) {
          setPalette(data.palette);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [currentTrack?.videoId, currentThumb]);

  const activePalette = currentThumb && !currentThumb.startsWith("/") ? palette : DEFAULT_PALETTE;

  // Navigator MediaSession API for lock-screen / hardware media keys
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }

    try {
      if (currentTrack && typeof MediaMetadata === "function") {
        const art = upgradeArtworkUrl(
          currentTrack.thumbnailHigh || currentTrack.thumbnail,
          512
        );
        navigator.mediaSession.metadata = new MediaMetadata({
          title: currentTrack.title,
          artist: currentTrack.artist,
          album: currentTrack.album?.name || "Lumina Music",
          artwork: art
            ? [
                { src: art, sizes: "512x512", type: "image/jpeg" },
                {
                  src: upgradeArtworkUrl(art, 256),
                  sizes: "256x256",
                  type: "image/jpeg",
                },
              ]
            : [],
        });
      } else {
        navigator.mediaSession.metadata = null;
      }

      navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
    } catch {
      // Ignore MediaSession metadata errors on constrained mobile webviews
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    try {
      ms.setActionHandler("play", () => {
        if (!isPlaying && !isBuffering) togglePlayPause();
      });
      ms.setActionHandler("pause", () => {
        if (isPlaying || isBuffering) togglePlayPause();
      });
      ms.setActionHandler("previoustrack", () => previousTrack());
      ms.setActionHandler("nexttrack", () => nextTrack());
      ms.setActionHandler("seekto", (details) => {
        if (typeof details.seekTime === "number") {
          seek(details.seekTime);
        }
      });
      ms.setActionHandler("seekbackward", (details) => {
        const cur = getActiveCurrentTime();
        seek(Math.max(0, cur - (details.seekOffset ?? 10)));
      });
      ms.setActionHandler("seekforward", (details) => {
        const cur = getActiveCurrentTime();
        seek(cur + (details.seekOffset ?? 10));
      });
    } catch {
      // Ignore unsupported handlers
    }

    return () => {
      try {
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("previoustrack", null);
        ms.setActionHandler("nexttrack", null);
        ms.setActionHandler("seekto", null);
        ms.setActionHandler("seekbackward", null);
        ms.setActionHandler("seekforward", null);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, [getActiveCurrentTime, isPlaying, isBuffering, nextTrack, previousTrack, seek, togglePlayPause]);

  useEffect(() => {
    if (
      typeof navigator === "undefined" ||
      !("mediaSession" in navigator) ||
      typeof navigator.mediaSession.setPositionState !== "function"
    ) {
      return;
    }
    if (duration > 0 && Number.isFinite(currentTime)) {
      try {
        navigator.mediaSession.setPositionState({
          duration,
          playbackRate: 1,
          position: Math.min(currentTime, duration),
        });
      } catch {
        // Ignore out-of-range sync ticks
      }
    }
  }, [currentTime, duration]);

  const timeValue = useMemo<AudioTimeContextValue>(
    () => ({ currentTime, duration }),
    [currentTime, duration]
  );

  const value = useMemo<AudioContextValue>(
    () => ({
      queue,
      currentIndex,
      currentTrack,
      upNextTracks,
      isPlaying,
      isBuffering,
      activeEngine,
      streamError,
      volume,
      isMuted,
      isShuffled,
      repeatMode,
      palette: activePalette,
      isExpandedPlayer,
      isQueueOpen,
      isEqOpen,
      eqBands: dsp.eqBands,
      eqPreset: dsp.eqPreset,
      normalizationEnabled: dsp.normalizationEnabled,
      isAutoplayEnabled: dsp.isAutoplayEnabled,
      crossfadeEnabled: dsp.crossfadeEnabled,
      crossfadeSeconds: dsp.crossfadeSeconds,
      setExpandedPlayer,
      setQueueOpen,
      setEqOpen,
      setEqBand,
      applyEqPreset,
      toggleNormalization,
      toggleAutoplay,
      toggleCrossfade,
      setCrossfadeSeconds,
      playTrack,
      playQueue,
      playRadio,
      togglePlayPause,
      nextTrack,
      previousTrack,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      addToQueue,
      playNextInQueue,
      reorderUpcoming,
      setUpcomingTracks,
      removeUpcomingAt,
      jumpToQueueIndex,
      clearUpcoming,
      refreshCurrentStream,
    }),
    [
      queue,
      currentIndex,
      currentTrack,
      upNextTracks,
      isPlaying,
      isBuffering,
      activeEngine,
      streamError,
      volume,
      isMuted,
      isShuffled,
      repeatMode,
      activePalette,
      isExpandedPlayer,
      isQueueOpen,
      isEqOpen,
      dsp,
      setEqBand,
      applyEqPreset,
      toggleNormalization,
      toggleAutoplay,
      toggleCrossfade,
      setCrossfadeSeconds,
      playTrack,
      playQueue,
      playRadio,
      togglePlayPause,
      nextTrack,
      previousTrack,
      seek,
      setVolume,
      toggleMute,
      toggleShuffle,
      cycleRepeat,
      addToQueue,
      playNextInQueue,
      reorderUpcoming,
      setUpcomingTracks,
      removeUpcomingAt,
      jumpToQueueIndex,
      clearUpcoming,
      refreshCurrentStream,
    ]
  );

  return (
    <AudioEngineContext.Provider value={value}>
      <AudioTimeContext.Provider value={timeValue}>
        {children}
      </AudioTimeContext.Provider>
    </AudioEngineContext.Provider>
  );
}

export function useAudio(): AudioContextValue {
  const ctx = useContext(AudioEngineContext);
  if (!ctx) {
    throw new Error("useAudio must be used within an AudioProvider");
  }
  return ctx;
}

export function useAudioTime(): AudioTimeContextValue {
  return useContext(AudioTimeContext);
}
