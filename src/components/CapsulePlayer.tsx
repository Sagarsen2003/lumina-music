"use client";

import React, { useEffect } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  MessageSquareQuote,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAudio, useAudioTime } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";
import { formatTime } from "@/lib/format";
import {
  prefetchCollection,
  resolveArtistIdFromTrack,
} from "@/lib/collection-cache";
import { ArtworkImage, MarqueeText } from "@/components/ui/LiquidGlass";
import { ArtistLinks } from "@/components/ArtistLinks";

export function CapsulePlayer({
  isSidebarCollapsed = false,
}: {
  isSidebarCollapsed?: boolean;
}) {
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
    isQueueOpen,
    isEqOpen,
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
    refreshCurrentStream,
  } = useAudio();
  const { currentTime, duration } = useAudioTime();

  const { isLiked, toggleLike } = useLibrary();
  const { isOffline, isDownloading, downloadTrack, removeOfflineTrack } =
    useOffline();

  const progress =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;
  const liked = currentTrack ? isLiked(currentTrack.videoId) : false;
  const offline = currentTrack ? isOffline(currentTrack.videoId) : false;
  const downloading = currentTrack ? isDownloading(currentTrack.videoId) : false;

  // Prefetch the currently playing track's artist so clicking their name opens instantly
  useEffect(() => {
    if (!currentTrack) return;
    const { artistId } = resolveArtistIdFromTrack(currentTrack);
    prefetchCollection("artist", artistId);
  }, [currentTrack]);

  const desktopInsetClass = isSidebarCollapsed
    ? "md:left-[88px]"
    : "md:left-[252px]";

  if (!currentTrack) {
    return null;
  }

  return (
    <>
      {/* =======================================================
          MOBILE: Dynamic Island-style Compact Mini-Player
          ======================================================= */}
      <div className="md:hidden fixed bottom-[76px] inset-x-3 z-40">
        <div
          onClick={() => setExpandedPlayer(true)}
          className="relative liquid-glass-elevated specular-shine rounded-full px-2.5 py-2 flex items-center gap-2.5 overflow-hidden cursor-pointer tab-fade-in"
        >
          <ArtworkImage
            src={currentTrack.thumbnail}
            alt={currentTrack.title}
            className="w-10 h-10 shrink-0 shadow-lg"
            roundedClass="rounded-full"
          />

          <div className="min-w-0 flex-1">
            <MarqueeText
              text={currentTrack.title}
              className="text-[13px] font-semibold text-white leading-tight"
            />
            <div className="text-[11px] text-white/60 truncate">
              <ArtistLinks track={currentTrack} />
            </div>
          </div>

          <div
            className="flex items-center gap-1 pr-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {streamError && (
              <button
                type="button"
                onClick={refreshCurrentStream}
                aria-label="Retry audio stream"
                title={streamError}
                className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 flex items-center justify-center active:scale-90 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={isPlaying ? "Pause" : "Play"}
              className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shadow-md active:scale-90 transition-transform duration-150 cursor-pointer"
            >
              {isBuffering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4 fill-black" />
              ) : (
                <Play className="w-4 h-4 fill-black ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next Track"
              className="w-8 h-8 rounded-full hover:bg-white/15 flex items-center justify-center text-white active:scale-90 transition-transform duration-150 cursor-pointer"
            >
              <SkipForward className="w-4 h-4 fill-white" />
            </button>
          </div>

          {/* Glowing micro progress arc along bottom edge */}
          <div className="absolute bottom-0 left-4 right-4 h-[2px] bg-white/10 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{
                width: `${progress}%`,
                background: `linear-gradient(90deg, ${palette.vibrant}, #ffffff)`,
              }}
            />
          </div>
        </div>
      </div>

      {/* =======================================================
          DESKTOP: Detached Liquid Glass Floating Capsule Player
          ======================================================= */}
      <div
        className={`hidden md:flex justify-center fixed bottom-5 ${desktopInsetClass} right-4 z-30 pointer-events-none transition-[left] duration-300 ease-out`}
      >
        <div
          style={{
            backgroundColor: "rgba(12, 22, 43, calc(0.88 * var(--glass-alpha, 1)))",
          }}
          className="pointer-events-auto w-full max-w-[980px] rounded-[28px] px-3.5 sm:px-5 py-2.5 flex flex-col gap-1.5 backdrop-blur-md border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.42),inset_1px_0_0_rgba(56,189,248,0.28),inset_-1px_0_0_rgba(192,132,252,0.24),0_24px_60px_-10px_rgba(0,0,0,0.75)] overflow-hidden tab-fade-in"
        >
          <div className="flex items-center justify-between gap-2 lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] lg:gap-4">
            {/* Left: Artwork + Title + Clickable Artist + Like */}
            <div className="flex items-center gap-2.5 lg:gap-3 min-w-0 flex-1 lg:flex-none">
              <button
                type="button"
                onClick={() => setExpandedPlayer(true)}
                aria-label="Expand Now Playing"
                title="Expand Now Playing"
                className="relative group shrink-0 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
              >
                <ArtworkImage
                  src={currentTrack.thumbnail}
                  alt={currentTrack.title}
                  className="w-11 h-11 lg:w-12 lg:h-12 shadow-[0_10px_24px_rgba(0,0,0,0.6)]"
                  roundedClass="rounded-[12px]"
                />
                <span className="absolute inset-0 rounded-[12px] bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Maximize2 className="w-4 h-4 text-white" />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <div
                  onClick={() => setExpandedPlayer(true)}
                  className="cursor-pointer"
                >
                  <MarqueeText
                    text={currentTrack.title}
                    className="text-[14px] font-semibold text-white leading-snug"
                  />
                </div>
                <div className="text-[12px] text-white/65 leading-snug truncate">
                  <ArtistLinks track={currentTrack} />
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleLike(currentTrack)}
                aria-label={liked ? "Remove from Liked" : "Like Song"}
                title={liked ? "Remove from Liked" : "Like Song"}
                className={`p-1.5 rounded-full shrink-0 transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  liked
                    ? "text-rose-400"
                    : "text-white/50 hover:text-white hover:bg-white/10"
                }`}
              >
                <Heart className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`} />
              </button>
            </div>

            {/* Center: Transport Controls */}
            <div className="flex flex-col items-center justify-center shrink-0">
              <div className="flex items-center gap-1 lg:gap-3">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label={isShuffled ? "Disable Shuffle" : "Enable Shuffle"}
                  title="Shuffle"
                  className={`p-1.5 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                    isShuffled
                      ? "text-white bg-white/15"
                      : "text-white/50 hover:text-white"
                  }`}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={previousTrack}
                  aria-label="Previous Track"
                  title="Previous"
                  className="p-1.5 rounded-full text-white/85 hover:text-white hover:bg-white/10 transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                >
                  <SkipBack className="w-4.5 h-4.5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={isPlaying ? "Pause" : "Play"}
                  title={isPlaying ? "Pause" : "Play"}
                  className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-[0_0_24px_rgba(255,255,255,0.4)] transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
                >
                  {isBuffering ? (
                    <Loader2 className="w-4.5 h-4.5 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-4.5 h-4.5 fill-black" />
                  ) : (
                    <Play className="w-4.5 h-4.5 fill-black ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="Next Track"
                  title="Next"
                  className="p-1.5 rounded-full text-white/85 hover:text-white hover:bg-white/10 transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                >
                  <SkipForward className="w-4.5 h-4.5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={cycleRepeat}
                  aria-label={`Repeat: ${repeatMode}`}
                  title={`Repeat: ${repeatMode}`}
                  className={`p-1.5 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                    repeatMode !== "off"
                      ? "text-white bg-white/15"
                      : "text-white/50 hover:text-white"
                  }`}
                >
                  {repeatMode === "one" ? (
                    <Repeat1 className="w-3.5 h-3.5" />
                  ) : (
                    <Repeat className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {/* Right: Volume + Lyrics + Queue + Refresh on Error */}
            <div className="flex items-center justify-end gap-0.5 md:gap-1 lg:gap-1.5 min-w-0 shrink-0 lg:shrink">
              {streamError && (
                <button
                  type="button"
                  onClick={refreshCurrentStream}
                  aria-label="Refresh audio stream"
                  title={`${streamError} Click to refresh stream`}
                  className="px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[11px] flex items-center gap-1 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}

              {/* Volume Control */}
              <div className="hidden lg:flex items-center gap-1.5 w-20 xl:w-24 shrink-0">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                  title={isMuted || volume === 0 ? "Unmute" : "Mute"}
                  className="p-1 text-white/65 hover:text-white transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <div className="relative flex-1 h-5 flex items-center">
                  <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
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
                    className="glass-range absolute inset-0 w-full opacity-0 hover:opacity-100 transition-opacity"
                  />
                </div>
              </div>

              {/* Offline Cache Download Toggle */}
              <button
                type="button"
                onClick={() => {
                  if (downloading) return;
                  if (offline) {
                    void removeOfflineTrack(currentTrack.videoId);
                  } else {
                    void downloadTrack(currentTrack);
                  }
                }}
                aria-label={
                  downloading
                    ? "Downloading for offline playback"
                    : offline
                      ? "Remove offline download"
                      : "Download for offline playback"
                }
                title={
                  downloading
                    ? "Downloading for offline playback…"
                    : offline
                      ? "Cached offline in IndexedDB (click to remove)"
                      : "Download for offline playback"
                }
                className={`hidden lg:inline-flex p-2 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  offline
                    ? "text-emerald-400 hover:bg-white/12"
                    : downloading
                      ? "text-sky-300"
                      : "text-white/70 hover:text-white hover:bg-white/12"
                }`}
              >
                {downloading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : offline ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
              </button>

              {/* EQ & Audio Engine Toggle */}
              <button
                type="button"
                onClick={() => setEqOpen(!isEqOpen)}
                aria-label="Equalizer and Audio Normalization"
                title="Equalizer & Audio Normalization"
                className={`hidden lg:inline-flex p-2 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  isEqOpen
                    ? "bg-white/20 text-white border border-white/25"
                    : "text-white/70 hover:text-white hover:bg-white/12"
                }`}
              >
                <Sliders className="w-4 h-4" />
              </button>

              {/* Lyrics / Now Playing Toggle */}
              <button
                type="button"
                onClick={() => setExpandedPlayer(true)}
                aria-label="Lyrics and Full Screen Player"
                title="Lyrics & Full Screen Player"
                className="p-2 rounded-full text-white/70 hover:text-white hover:bg-white/12 transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer"
              >
                <MessageSquareQuote className="w-4 h-4" />
              </button>

              {/* Queue Toggle */}
              <button
                type="button"
                onClick={() => setQueueOpen(!isQueueOpen)}
                aria-label="Up Next Queue"
                title="Up Next Queue"
                className={`hidden lg:inline-flex p-2 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  isQueueOpen
                    ? "bg-white/20 text-white border border-white/25"
                    : "text-white/70 hover:text-white hover:bg-white/12"
                }`}
              >
                <ListMusic className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Interactive Glowing Progress Scrubber */}
          <div className="flex items-center gap-2.5 px-1">
            <span className="text-[11px] font-mono tabular-nums text-white/50 w-9 text-right">
              {formatTime(currentTime)}
            </span>

            <div className="relative flex-1 h-4 flex items-center group">
              <div className="w-full h-[5px] rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-100"
                  style={{
                    width: `${progress}%`,
                    background: `linear-gradient(90deg, ${palette.vibrant}, #ffffff)`,
                    boxShadow: `0 0 14px ${palette.vibrant}`,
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
                aria-label="Seek audio position"
                className="glass-range absolute inset-0 w-full"
              />
            </div>

            <span className="text-[11px] font-mono tabular-nums text-white/50 w-9">
              {formatTime(duration)}
            </span>
          </div>
        </div>
      </div>
    </>
  );
}
