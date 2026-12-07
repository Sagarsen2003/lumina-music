"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  ChevronDown,
  Disc3,
  Heart,
  Infinity as InfinityIcon,
  ListMusic,
  Loader2,
  MessageSquareQuote,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { LyricsResponse, Track } from "@/types/music";
import { useAudio, useAudioTime } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { APPLE_SPRING, APPLE_SPRING_SOFT } from "@/lib/motion";
import { formatTime, upgradeArtworkUrl } from "@/lib/format";
import { ArtworkImage, MarqueeText } from "@/components/ui/LiquidGlass";
import { TrackRow } from "@/components/TrackRow";
import { ArtistLinks } from "@/components/ArtistLinks";

interface ExpandedPlayerProps {
  onStartRadio?: (track: Track) => void;
}

function LyricsBubbleIcon({ active }: { active: boolean }) {
  if (active) {
    return (
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="w-6 h-6"
        fill="currentColor"
      >
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M6.5 3.5h11a3.5 3.5 0 0 1 3.5 3.5v8.5a3.5 3.5 0 0 1-3.5 3.5h-6.8l-3.4 2.55A.8.8 0 0 1 6 20.9V19A3.5 3.5 0 0 1 3 15.5V7A3.5 3.5 0 0 1 6.5 3.5Zm2 6a1.45 1.45 0 0 0-1.45 1.45v.6c0 .8.65 1.45 1.45 1.45h.35v.45c0 .5-.35.9-.95 1.15a.65.65 0 0 0 .42 1.23c1.35-.46 2.08-1.42 2.08-2.68V10.95A1.45 1.45 0 0 0 8.95 9.5H8.5Zm6 0a1.45 1.45 0 0 0-1.45 1.45v.6c0 .8.65 1.45 1.45 1.45h.35v.45c0 .5-.35.9-.95 1.15a.65.65 0 0 0 .42 1.23c1.35-.46 2.08-1.42 2.08-2.68V10.95A1.45 1.45 0 0 0 14.95 9.5H14.5Z"
        />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="w-6 h-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.85}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M6.5 4h11A3 3 0 0 1 20.5 7v8a3 3 0 0 1-3 3h-6.9l-3.4 2.55a.65.65 0 0 1-1.05-.52V18A3 3 0 0 1 3.5 15V7a3 3 0 0 1 3-3Z" />
      <path d="M9.5 10.25h.01M14.5 10.25h.01" strokeWidth={2.5} />
    </svg>
  );
}

export function ExpandedPlayer({
  onStartRadio,
}: ExpandedPlayerProps) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    streamError,
    volume,
    isMuted,
    isShuffled,
    repeatMode,
    palette,
    isExpandedPlayer,
    isQueueOpen,
    isEqOpen,
    isAutoplayEnabled,
    setExpandedPlayer,
    setQueueOpen,
    setEqOpen,
    togglePlayPause,
    nextTrack,
    previousTrack,
    seek,
    setVolume,
    toggleMute,
    toggleShuffle,
    cycleRepeat,
    toggleAutoplay,
    refreshCurrentStream,
  } = useAudio();
  const { currentTime, duration } = useAudioTime();

  const { isLiked, toggleLike } = useLibrary();

  const [lyricsState, setLyricsState] = useState<{
    videoId: string;
    data: LyricsResponse;
  } | null>(null);
  const [relatedState, setRelatedState] = useState<{
    videoId: string;
    tracks: Track[];
  } | null>(null);
  const [rightTab, setRightTab] = useState<"lyrics" | "related">("lyrics");
  const [isLyricsVisible, setIsLyricsVisible] = useState(true);
  const [mobilePane, setMobilePane] = useState<"player" | "lyrics" | "related">(
    "player"
  );

  const lyricsScrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const userScrollingUntilRef = useRef(0);

  const trackVideoId = currentTrack?.videoId ?? "";
  const trackTitle = currentTrack?.title ?? "";
  const trackArtist = currentTrack?.artist ?? "";
  const trackAlbum = currentTrack?.album?.name ?? "";
  const trackDuration = currentTrack?.durationSeconds ?? 0;

  // Fetch synced lyrics from /api/lyrics (cached lrclib.net proxy)
  useEffect(() => {
    if (!trackVideoId || !isExpandedPlayer) return;

    let cancelled = false;
    const params = new URLSearchParams({
      title: trackTitle,
      artist: trackArtist,
      videoId: trackVideoId,
    });
    if (trackAlbum) params.set("album", trackAlbum);
    if (trackDuration > 0) {
      params.set("duration", String(Math.round(trackDuration)));
    }

    fetch(`/api/lyrics?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: LyricsResponse | null) => {
        if (!cancelled) {
          setLyricsState({
            videoId: trackVideoId,
            data: data ?? {
              found: false,
              synced: false,
              source: "none",
              lines: [],
            },
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLyricsState({
            videoId: trackVideoId,
            data: { found: false, synced: false, source: "none", lines: [] },
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    trackVideoId,
    trackTitle,
    trackArtist,
    trackAlbum,
    trackDuration,
    isExpandedPlayer,
  ]);

  // Fetch related / autoplay tracks from /api/radio when Related tab is viewed
  useEffect(() => {
    if (!trackVideoId || !isExpandedPlayer) return;
    if (rightTab !== "related" && mobilePane !== "related") return;
    if (relatedState?.videoId === trackVideoId) return;

    let cancelled = false;
    fetch(`/api/radio?videoId=${encodeURIComponent(trackVideoId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { tracks?: Track[] } | null) => {
        if (!cancelled) {
          setRelatedState({
            videoId: trackVideoId,
            tracks: data?.tracks ?? [],
          });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRelatedState({ videoId: trackVideoId, tracks: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    trackVideoId,
    isExpandedPlayer,
    rightTab,
    mobilePane,
    relatedState?.videoId,
  ]);

  const lyricsLoading =
    Boolean(trackVideoId) &&
    isExpandedPlayer &&
    lyricsState?.videoId !== trackVideoId;
  const lyricsData =
    trackVideoId && lyricsState?.videoId === trackVideoId
      ? lyricsState.data
      : null;

  const relatedLoading =
    Boolean(trackVideoId) &&
    isExpandedPlayer &&
    (rightTab === "related" || mobilePane === "related") &&
    relatedState?.videoId !== trackVideoId;
  const relatedTracks =
    trackVideoId && relatedState?.videoId === trackVideoId
      ? relatedState.tracks
      : [];

  // Determine active lyric line index based on currentTime
  const activeLineIndex = useMemo(() => {
    if (!lyricsData?.found || !lyricsData.synced || lyricsData.lines.length === 0) {
      return -1;
    }
    const timeMs = currentTime * 1000 + 180;
    let idx = -1;
    for (let i = 0; i < lyricsData.lines.length; i++) {
      if (lyricsData.lines[i].timeMs <= timeMs) {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  }, [currentTime, lyricsData]);

  // Auto-scroll active lyric line inside its own scroll container
  useEffect(() => {
    if (!isExpandedPlayer || activeLineIndex < 0) return;
    if (Date.now() < userScrollingUntilRef.current) return;
    const container = lyricsScrollRef.current;
    const el = lineRefs.current[activeLineIndex];
    if (container && el) {
      const targetTop =
        el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
      container.scrollTo({
        top: Math.max(0, targetTop),
        behavior: "smooth",
      });
    }
  }, [activeLineIndex, isExpandedPlayer, mobilePane, rightTab]);

  useEffect(() => {
    if (!isExpandedPlayer) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isEqOpen && !isQueueOpen) {
        setExpandedPlayer(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isEqOpen, isExpandedPlayer, isQueueOpen, setExpandedPlayer]);

  if (!currentTrack) return null;

  const liked = isLiked(currentTrack.videoId);
  const progress =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const highArt = upgradeArtworkUrl(
    currentTrack.thumbnailHigh || currentTrack.thumbnail,
    1080
  );

  const showLyricsPane = rightTab === "lyrics" && mobilePane !== "related";
  const showRelatedPane = rightTab === "related" || mobilePane === "related";

  return (
    <AnimatePresence>
      {isExpandedPlayer && (
        <motion.div
          key="expanded-now-playing"
          initial={{ opacity: 0, y: "100%", scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: "100%", scale: 0.97 }}
          transition={APPLE_SPRING}
          style={{
            backgroundColor: "rgba(7, 8, 15, calc(0.84 * var(--glass-alpha, 1)))",
          }}
          className="fixed inset-0 z-50 flex flex-col overflow-hidden backdrop-blur-md"
        >
          {/* GPU-Composited Dynamic Artwork Color Backdrop */}
          <div
            aria-hidden="true"
            style={{ contain: "strict", transform: "translate3d(0,0,0)" }}
            className="absolute inset-0 -z-10 overflow-hidden pointer-events-none"
          >
            {highArt && (
              <div
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[220px] h-[220px] scale-[4.2] opacity-25 blur-xl transition-opacity duration-700 transform-gpu"
                style={{
                  backgroundImage: `url(${highArt})`,
                  backgroundSize: "cover",
                  backgroundPosition: "center",
                }}
              />
            )}
            <div
              className="aurora-curtain-1 absolute -top-[20%] -left-[14%] w-[78vw] h-[78vw] rounded-full opacity-55 transform-gpu"
              style={{
                background: `radial-gradient(circle, ${palette.vibrant} 0%, ${palette.darkVibrant} 38%, transparent 72%)`,
              }}
            />
            <div
              className="aurora-curtain-2 absolute -bottom-[24%] -right-[12%] w-[74vw] h-[74vw] rounded-full opacity-50 transform-gpu"
              style={{
                background: `radial-gradient(circle, ${palette.accent} 0%, ${palette.muted} 38%, transparent 72%)`,
              }}
            />
            <div className="absolute inset-0 bg-[#030712]/42" />
          </div>

          {/* Top Bar */}
          <header className="relative z-10 flex items-center justify-between gap-1 sm:gap-2 px-2.5 sm:px-8 pt-3 sm:pt-4 pb-2 shrink-0">
            <motion.button
              whileHover={{ scale: 1.06 }}
              whileTap={{ scale: 0.92 }}
              transition={APPLE_SPRING}
              onClick={() => setExpandedPlayer(false)}
              aria-label="Collapse"
              className="liquid-glass-pill px-2.5 sm:px-3.5 py-2 rounded-full flex items-center gap-1.5 text-xs font-medium text-white/90 cursor-pointer shrink-0"
            >
              <ChevronDown className="w-4 h-4" />
              <span className="hidden sm:inline">Collapse</span>
            </motion.button>

            <div className="flex items-center gap-1 sm:gap-2 min-w-0">
              <div className="lg:hidden liquid-glass-pill rounded-full p-0.5 sm:p-1 flex items-center gap-0.5 sm:gap-1">
                <button
                  onClick={() => setMobilePane("player")}
                  className={`px-2 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                    mobilePane === "player"
                      ? "bg-white text-black"
                      : "text-white/75"
                  }`}
                >
                  Player
                </button>
                <button
                  onClick={() => {
                    setRightTab("lyrics");
                    setMobilePane("lyrics");
                  }}
                  className={`px-2 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                    mobilePane === "lyrics"
                      ? "bg-white text-black"
                      : "text-white/75"
                  }`}
                >
                  Lyrics
                </button>
                <button
                  onClick={() => {
                    setRightTab("related");
                    setMobilePane("related");
                  }}
                  className={`px-2 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-medium transition-colors cursor-pointer ${
                    mobilePane === "related"
                      ? "bg-white text-black"
                      : "text-white/75"
                  }`}
                >
                  Related
                </button>
              </div>
              <span className="hidden lg:inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-white/55">
                <Disc3
                  className={`w-3.5 h-3.5 ${isPlaying ? "animate-spin" : ""}`}
                  style={isPlaying ? { animationDuration: "5s" } : undefined}
                />
                Now Playing
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <motion.button
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                transition={APPLE_SPRING}
                onClick={() => setEqOpen(true)}
                title="Equalizer & Sound Check"
                aria-label="Equalizer & Sound Check"
                className="liquid-glass-pill p-2 sm:p-2.5 rounded-full text-white/80 hover:text-white cursor-pointer"
              >
                <Sliders className="w-4 h-4" />
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                transition={APPLE_SPRING}
                onClick={refreshCurrentStream}
                title="Refresh Direct Audio Stream"
                aria-label="Refresh Direct Audio Stream"
                className="hidden min-[380px]:inline-flex liquid-glass-pill p-2 sm:p-2.5 rounded-full text-white/80 hover:text-white cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
              </motion.button>
              <motion.button
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.92 }}
                transition={APPLE_SPRING}
                onClick={() => setQueueOpen(true)}
                title="Open Up Next Queue"
                aria-label="Open Up Next Queue"
                className="liquid-glass-pill p-2 sm:p-2.5 rounded-full text-white/80 hover:text-white cursor-pointer"
              >
                <ListMusic className="w-4 h-4" />
              </motion.button>
            </div>
          </header>

          {/* Main Spatial Grid: Left Artwork + Controls | Right Unboxed Lyrics & Related/Autoplay */}
          <div className="flex-1 min-h-0 overflow-y-auto glass-scroll max-w-[1380px] w-full mx-auto px-4 sm:px-10 pb-8 lg:pb-10 pt-2 grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-12 items-center">
            {/* LEFT COLUMN: Floating Artwork + Transport Controls */}
            <motion.div
              layout="position"
              transition={APPLE_SPRING_SOFT}
              className={`${
                isLyricsVisible ? "lg:col-span-5" : "lg:col-span-12"
              } flex flex-col items-center justify-center max-w-[440px] w-full mx-auto ${
                mobilePane !== "player" ? "hidden lg:flex" : "flex"
              }`}
            >
              <motion.div
                animate={{
                  scale: isPlaying ? 1 : 0.93,
                  y: isPlaying ? 0 : 4,
                }}
                transition={APPLE_SPRING_SOFT}
                className="relative w-[clamp(132px,min(34dvh,64vw),360px)] aspect-square mb-3 sm:mb-5"
              >
                <div
                  aria-hidden="true"
                  className="absolute -inset-4 rounded-[36px] blur-2xl opacity-50 transition-colors duration-1000"
                  style={{ backgroundColor: palette.vibrant }}
                />
                <ArtworkImage
                  src={highArt}
                  alt={currentTrack.title}
                  className="relative w-full h-full shadow-[0_34px_75px_-14px_rgba(0,0,0,0.85)] border border-white/25"
                  roundedClass="rounded-[28px]"
                />
              </motion.div>

              <div className="w-full flex items-center justify-between gap-3 mb-4">
                <div className="min-w-0 flex-1">
                  <MarqueeText
                    text={currentTrack.title}
                    className="text-xl sm:text-2xl font-bold tracking-tight text-white"
                  />
                  <div className="text-sm sm:text-base text-white/70 truncate mt-0.5 flex items-center gap-1.5">
                    <ArtistLinks
                      track={currentTrack}
                      onAfterNavigate={() => setExpandedPlayer(false)}
                    />
                    {currentTrack.album?.name && (
                      <span className="truncate text-white/55">
                        — {currentTrack.album.name}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onStartRadio && (
                    <motion.button
                      whileHover={{ scale: 1.1 }}
                      whileTap={{ scale: 0.9 }}
                      transition={APPLE_SPRING}
                      onClick={() => onStartRadio(currentTrack)}
                      aria-label="Create Station"
                      title="Create Station"
                      className="liquid-glass-pill p-2.5 rounded-full text-white/80 hover:text-white cursor-pointer"
                    >
                      <Radio className="w-4 h-4" />
                    </motion.button>
                  )}
                  <motion.button
                    whileHover={{ scale: 1.12 }}
                    whileTap={{ scale: 0.88 }}
                    transition={APPLE_SPRING}
                    onClick={() => toggleLike(currentTrack)}
                    aria-label={liked ? "Remove from Liked" : "Like Song"}
                    title={liked ? "Remove from Liked" : "Like Song"}
                    className={`liquid-glass-pill p-2.5 rounded-full cursor-pointer ${
                      liked ? "text-rose-400" : "text-white/80 hover:text-white"
                    }`}
                  >
                    <Heart
                      className={`w-4.5 h-4.5 ${liked ? "fill-rose-400" : ""}`}
                    />
                  </motion.button>
                </div>
              </div>

              {streamError && (
                <button
                  type="button"
                  onClick={refreshCurrentStream}
                  className="w-full mb-3 px-3.5 py-2 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-100 text-xs flex items-center justify-between gap-2 hover:bg-amber-500/20 transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <AlertCircle className="w-4 h-4 text-amber-300 shrink-0" />
                    <span className="truncate">{streamError}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white shrink-0">
                    <RefreshCw className="w-3 h-3" />
                    Retry
                  </span>
                </button>
              )}

              {/* Scrubber */}
              <div className="w-full mb-5">
                <div className="relative h-5 flex items-center">
                  <div className="w-full h-1.5 rounded-full bg-white/18 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-100"
                      style={{
                        width: `${progress}%`,
                        background: `linear-gradient(90deg, ${palette.vibrant}, #ffffff)`,
                        boxShadow: `0 0 18px ${palette.vibrant}`,
                      }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={duration > 0 ? duration : 100}
                    step={0.2}
                    value={Math.min(currentTime, duration || 100)}
                    onChange={(e) => seek(Number(e.target.value))}
                    aria-label="Seek position"
                    className="glass-range absolute inset-0 w-full"
                  />
                </div>
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-white/55 mt-1">
                  <span>{formatTime(currentTime)}</span>
                  <span>
                    -{formatTime(Math.max(0, duration - currentTime))}
                  </span>
                </div>
              </div>

              {/* Transport Controls */}
              <div className="w-full flex items-center justify-between px-2 mb-5">
                <motion.button
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                  transition={APPLE_SPRING}
                  onClick={toggleShuffle}
                  aria-label={isShuffled ? "Disable Shuffle" : "Enable Shuffle"}
                  title="Shuffle"
                  className={`p-2.5 rounded-full cursor-pointer ${
                    isShuffled
                      ? "bg-white/20 text-white"
                      : "text-white/55 hover:text-white"
                  }`}
                >
                  <Shuffle className="w-4.5 h-4.5" />
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.88 }}
                  transition={APPLE_SPRING}
                  onClick={previousTrack}
                  aria-label="Previous Track"
                  title="Previous Track"
                  className="p-3 rounded-full text-white hover:bg-white/10 cursor-pointer"
                >
                  <SkipBack className="w-7 h-7 fill-white" />
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.07 }}
                  whileTap={{ scale: 0.9 }}
                  transition={APPLE_SPRING}
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  title={isPlaying ? "Pause" : "Play"}
                  className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-[0_0_36px_rgba(255,255,255,0.45)] cursor-pointer"
                >
                  {isBuffering ? (
                    <Loader2 className="w-7 h-7 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-7 h-7 fill-black" />
                  ) : (
                    <Play className="w-7 h-7 fill-black ml-1" />
                  )}
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.88 }}
                  transition={APPLE_SPRING}
                  onClick={nextTrack}
                  aria-label="Next Track"
                  title="Next Track"
                  className="p-3 rounded-full text-white hover:bg-white/10 cursor-pointer"
                >
                  <SkipForward className="w-7 h-7 fill-white" />
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.12 }}
                  whileTap={{ scale: 0.9 }}
                  transition={APPLE_SPRING}
                  onClick={cycleRepeat}
                  aria-label={`Repeat: ${repeatMode}`}
                  title={`Repeat: ${repeatMode}`}
                  className={`p-2.5 rounded-full cursor-pointer ${
                    repeatMode !== "off"
                      ? "bg-white/20 text-white"
                      : "text-white/55 hover:text-white"
                  }`}
                >
                  {repeatMode === "one" ? (
                    <Repeat1 className="w-4.5 h-4.5" />
                  ) : (
                    <Repeat className="w-4.5 h-4.5" />
                  )}
                </motion.button>
              </div>

              {/* Volume Bar */}
              <div className="w-full flex items-center gap-3 px-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                  title={isMuted || volume === 0 ? "Unmute" : "Mute"}
                  className="text-white/55 hover:text-white cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <div className="relative flex-1 h-4 flex items-center">
                  <div className="w-full h-1 rounded-full bg-white/20 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-white/85"
                      style={{ width: `${(isMuted ? 0 : volume) * 100}%` }}
                    />
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={isMuted ? 0 : volume}
                    onChange={(e) => setVolume(Number(e.target.value))}
                    aria-label="Volume"
                    className="glass-range absolute inset-0 w-full"
                  />
                </div>
              </div>
            </motion.div>

            {/* RIGHT COLUMN: Unboxed Synced Lyrics + Related / Autoplay */}
            <div
              className={`lg:col-span-7 h-full max-h-[calc(100dvh-104px)] lg:max-h-[calc(100dvh-132px)] min-h-0 lg:min-h-[340px] flex flex-col ${
                mobilePane === "player"
                  ? isLyricsVisible
                    ? "hidden lg:flex"
                    : "hidden"
                  : isLyricsVisible
                    ? "flex"
                    : "flex lg:hidden"
              }`}
            >
              <div className="h-full flex flex-col overflow-hidden">
                {/* Floating Segmented Header without Box Border */}
                <div className="px-2 sm:px-6 pt-1 pb-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="hidden lg:inline-flex bg-white/[0.06] rounded-full p-1 items-center gap-1">
                    <button
                      onClick={() => setRightTab("lyrics")}
                      className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        rightTab === "lyrics"
                          ? "text-white"
                          : "text-white/60 hover:text-white"
                      }`}
                    >
                      {rightTab === "lyrics" && (
                        <motion.span
                          layoutId="expanded-right-tab"
                          transition={APPLE_SPRING}
                          className="absolute inset-0 rounded-full bg-white/20 border border-white/25"
                        />
                      )}
                      <MessageSquareQuote className="relative z-10 w-3.5 h-3.5" />
                      <span className="relative z-10">
                        {lyricsData?.synced ? "Time-Synced Lyrics" : "Lyrics"}
                      </span>
                    </button>

                    <button
                      onClick={() => setRightTab("related")}
                      className={`relative px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                        rightTab === "related"
                          ? "text-white"
                          : "text-white/60 hover:text-white"
                      }`}
                    >
                      {rightTab === "related" && (
                        <motion.span
                          layoutId="expanded-right-tab"
                          transition={APPLE_SPRING}
                          className="absolute inset-0 rounded-full bg-white/20 border border-white/25"
                        />
                      )}
                      <Sparkles className="relative z-10 w-3.5 h-3.5" />
                      <span className="relative z-10">Related</span>
                    </button>
                  </div>

                  {showRelatedPane && (
                    <button
                      onClick={toggleAutoplay}
                      className={`ml-auto lg:ml-0 px-3 py-1 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                        isAutoplayEnabled
                          ? "bg-sky-400/20 text-sky-200 border-sky-300/35"
                          : "bg-white/10 text-white/60 border-white/15"
                      }`}
                    >
                      <InfinityIcon className="w-3.5 h-3.5" />
                      <span>Autoplay {isAutoplayEnabled ? "On" : "Off"}</span>
                    </button>
                  )}
                </div>

                {/* Tab Body */}
                {showLyricsPane && (
                  <div
                    ref={lyricsScrollRef}
                    onWheel={() => {
                      userScrollingUntilRef.current = Date.now() + 3200;
                    }}
                    onTouchMove={() => {
                      userScrollingUntilRef.current = Date.now() + 3200;
                    }}
                    className="relative flex-1 overflow-y-auto glass-scroll px-4 sm:px-8 py-12 pb-20 space-y-5 [mask-image:linear-gradient(to_bottom,transparent_0%,black_8%,black_88%,transparent_100%)]"
                  >
                    {lyricsLoading ? (
                      <div className="h-full flex flex-col items-center justify-center gap-3 text-white/60">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-sm">Fetching synced lyrics…</span>
                      </div>
                    ) : !lyricsData?.found ? (
                      <div className="h-full flex flex-col items-center justify-center text-center px-6">
                        <MessageSquareQuote className="w-10 h-10 text-white/25 mb-3" />
                        <p className="text-lg font-semibold text-white/75">
                          Lyrics unavailable for this track
                        </p>
                        <p className="text-sm text-white/45 mt-1 max-w-sm">
                          Switch to Related to discover similar audio tracks.
                        </p>
                      </div>
                    ) : lyricsData.instrumental ? (
                      <div className="h-full flex flex-col items-center justify-center text-center">
                        <Disc3
                          className="w-12 h-12 text-white/45 mb-3 animate-spin"
                          style={{ animationDuration: "8s" }}
                        />
                        <p className="text-xl font-semibold text-white/85">
                          Instrumental Track
                        </p>
                      </div>
                    ) : (
                      lyricsData.lines.map((line, i) => {
                        const isActive =
                          lyricsData.synced && i === activeLineIndex;
                        const distance =
                          activeLineIndex >= 0
                            ? Math.abs(i - activeLineIndex)
                            : 2;
                        const isPast =
                          lyricsData.synced &&
                          activeLineIndex >= 0 &&
                          i < activeLineIndex;

                        return (
                          <motion.button
                            key={`${line.timeMs}-${i}`}
                            ref={(el) => {
                              lineRefs.current[i] = el;
                            }}
                            whileHover={
                              lyricsData.synced
                                ? { scale: 1.015, x: 4 }
                                : undefined
                            }
                            transition={APPLE_SPRING}
                            onClick={() => {
                              if (lyricsData.synced) {
                                seek(line.timeSeconds);
                              }
                            }}
                            className={`block w-full text-left font-bold tracking-tight transition-all duration-500 origin-left ${
                              lyricsData.synced
                                ? "cursor-pointer"
                                : "cursor-default"
                            } ${
                              isActive
                                ? "text-2xl sm:text-[32px] leading-snug text-white scale-[1.03] drop-shadow-[0_0_26px_rgba(255,255,255,0.65)]"
                                : !lyricsData.synced
                                  ? "text-xl sm:text-2xl leading-relaxed text-white/80"
                                  : distance === 1
                                    ? `text-xl sm:text-[26px] leading-snug ${
                                        isPast
                                          ? "text-white/35"
                                          : "text-white/55"
                                      } blur-[0.45px]`
                                    : `text-xl sm:text-[25px] leading-snug ${
                                        isPast
                                          ? "text-white/25"
                                          : "text-white/40"
                                      } blur-[1.4px]`
                            }`}
                          >
                            {line.text}
                          </motion.button>
                        );
                      })
                    )}
                  </div>
                )}

                {showRelatedPane && (
                  <div className="flex-1 overflow-y-auto glass-scroll p-4 space-y-1">
                    {relatedLoading ? (
                      <div className="h-full flex flex-col items-center justify-center gap-3 text-white/60">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-sm">
                          Finding smart radio tracks…
                        </span>
                      </div>
                    ) : relatedTracks.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-sm text-white/55">
                        No related tracks returned for this song.
                      </div>
                    ) : (
                      relatedTracks.map((track, idx) => (
                        <TrackRow
                          key={`rel-${track.videoId}-${idx}`}
                          track={track}
                          index={idx}
                          queueContext={relatedTracks}
                          onStartRadio={onStartRadio}
                          compact
                        />
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom-Right Lyrics Window Toggle Button */}
          <motion.button
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            transition={APPLE_SPRING}
            onClick={() => {
              if (typeof window !== "undefined" && window.innerWidth >= 1024) {
                setIsLyricsVisible((prev) => !prev);
              } else {
                setMobilePane((prev) => {
                  if (prev === "player") {
                    setRightTab("lyrics");
                    return "lyrics";
                  }
                  return "player";
                });
              }
            }}
            aria-label={
              isLyricsVisible ? "Minimize lyrics window" : "Show lyrics window"
            }
            aria-pressed={isLyricsVisible}
            title={
              isLyricsVisible ? "Minimize lyrics window" : "Show lyrics window"
            }
            className={`hidden lg:inline-flex absolute bottom-6 right-8 z-20 p-2 rounded-full transition-colors cursor-pointer ${
              isLyricsVisible
                ? "text-white/80 hover:text-white"
                : "text-white/45 hover:text-white"
            }`}
          >
            <span className="hidden lg:inline-flex">
              <LyricsBubbleIcon active={isLyricsVisible} />
            </span>
            <span className="lg:hidden inline-flex">
              <LyricsBubbleIcon active={mobilePane !== "player"} />
            </span>
          </motion.button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
