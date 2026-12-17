"use client";

import { inCollection, isNativeTrack } from "@/lib/collection";
import { motion } from "framer-motion";
import React, { useEffect } from "react";
import {
  AlertCircle,
  FileAudio,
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

export function CapsulePlayer({ onExpand }: { onExpand: (lyrics?: boolean) => void }) {
  const {
    currentTrack,
    isPlaying,
    isBuffering,
    streamError,
    needsAudioFile,
    volume,
    isMuted,
    isShuffled,
    repeatMode,
    isQueueOpen,
    isEqOpen,
    isExpandedPlayer,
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
    if (!currentTrack || isNativeTrack(currentTrack.videoId)) return;
    const { artistId } = resolveArtistIdFromTrack(currentTrack);
    prefetchCollection("artist", artistId);
  }, [currentTrack]);

  if (!currentTrack) {
    return null;
  }

  return (
    <>
      {/* =======================================================
          MOBILE: Dynamic Island-style Compact Mini-Player
          ======================================================= */}
      <div aria-hidden={isExpandedPlayer} inert={isExpandedPlayer} className="compact-player fixed inset-x-3 z-40">
        <motion.div
          onPanEnd={(_, { offset }) => {
            if (offset.y < -36 && Math.abs(offset.x) < -offset.y) onExpand();
          }}
          onClick={() => onExpand()}
          className="relative player-glass rounded-full px-2.5 py-2 flex items-center gap-2.5 overflow-hidden cursor-pointer tab-fade-in"
        >
          <button data-mini-art type="button" className="shrink-0" aria-label="Expand Now Playing">
            <ArtworkImage
              src={currentTrack.thumbnail}
              alt={currentTrack.title}
              className="w-10 h-10 shrink-0 shadow-lg"
              roundedClass="rounded-[9px]"
            />
          </button>

          <div className="min-w-0 flex-1">
            <MarqueeText
              text={currentTrack.title}
              className="text-[14px] font-semibold text-ink leading-tight"
            />
            <div className="text-xs text-secondary truncate">
              {needsAudioFile ? "Choose audio file" : <ArtistLinks track={currentTrack} />}
            </div>
          </div>

          <div
            className="flex items-center gap-1 pr-1 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            {streamError && !needsAudioFile && (
              <button
                type="button"
                onClick={refreshCurrentStream}
                aria-label="Retry audio stream"
                title={streamError}
                className="w-8 h-8 rounded-full bg-white/10 border border-current/20 text-secondary flex items-center justify-center active:scale-90 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={togglePlayPause}
              aria-label={needsAudioFile ? "Choose audio file" : isPlaying ? "Pause" : "Play"}
              className="size-10 rounded-full text-ink flex items-center justify-center active:scale-90 transition-transform duration-150 cursor-pointer"
            >
              {needsAudioFile ? <FileAudio size={19} /> : isBuffering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="size-6 fill-current" />
              ) : (
                <Play className="size-6 fill-current ml-0.5" />
              )}
            </button>
            <button
              type="button"
              onClick={nextTrack}
              aria-label="Next Track"
              className="size-10 rounded-full hover:bg-white/15 flex items-center justify-center text-ink active:scale-90 transition-transform duration-150 cursor-pointer"
            >
              <SkipForward className="size-5 fill-current" />
            </button>
          </div>

          {/* Playback progress */}
          <div className="absolute bottom-1 left-7 right-7 h-[2px] bg-[var(--track)] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-150"
              style={{
                width: `${progress}%`,
                background: "var(--ink)",
              }}
            />
          </div>
        </motion.div>
      </div>

      {/* =======================================================
          DESKTOP: Detached Liquid Glass Floating Capsule Player
          ======================================================= */}
      <div
        aria-hidden={isExpandedPlayer} inert={isExpandedPlayer}
        className="desktop-player justify-center fixed z-30 pointer-events-none"
      >
        <div
          className="player-glass player-shell pointer-events-auto tab-fade-in"
        >
          <div className="player-row">
            <div className="player-transport">
                <button
                  type="button"
                  onClick={toggleShuffle}
                  aria-label={isShuffled ? "Disable Shuffle" : "Enable Shuffle"}
                  title="Shuffle"
                  className={`p-1.5 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                    isShuffled
                      ? "text-ink bg-white/15"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  <Shuffle className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={previousTrack}
                  aria-label="Previous Track"
                  title="Previous"
                  className="p-1.5 rounded-full text-ink hover:bg-white/10 transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                >
                  <SkipBack className="w-4.5 h-4.5 fill-current" />
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  aria-label={needsAudioFile ? "Choose audio file" : isPlaying ? "Pause" : "Play"}
                  title={needsAudioFile ? "Choose audio file" : isPlaying ? "Pause" : "Play"}
                  className="transport-play text-ink flex items-center justify-center transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
                >
                  {needsAudioFile ? <FileAudio size={19} /> : isBuffering ? (
                    <Loader2 className="w-4.5 h-4.5 animate-spin" />
                  ) : isPlaying ? (
                    <Pause className="w-4.5 h-4.5 fill-current" />
                  ) : (
                    <Play className="w-4.5 h-4.5 fill-current ml-0.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={nextTrack}
                  aria-label="Next Track"
                  title="Next"
                  className="p-1.5 rounded-full text-ink hover:bg-white/10 transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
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
                      ? "text-ink bg-white/15"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {repeatMode === "one" ? (
                    <Repeat1 className="w-3.5 h-3.5" />
                  ) : (
                    <Repeat className="w-3.5 h-3.5" />
                  )}
                </button>
            </div>
            <div className="player-info">
              <button
                type="button"
                onClick={() => onExpand()}
                data-mini-art
                aria-label="Expand Now Playing"
                title="Expand Now Playing"
                className="relative group shrink-0 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer"
              >
                <ArtworkImage
                  src={currentTrack.thumbnail}
                  alt={currentTrack.title}
                  className="size-11 shadow-md"
                  roundedClass="rounded-[8px]"
                />
                <span className="absolute inset-0 rounded-[8px] bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                  <Maximize2 className="w-4 h-4 text-white" />
                </span>
              </button>

              <div className="min-w-0 flex-1">
                <div
                  onClick={() => onExpand()}
                  className="cursor-pointer"
                >
                  <MarqueeText
                    text={currentTrack.title}
                    className="text-[14px] font-semibold text-ink leading-snug"
                  />
                </div>
                <div className="text-[12px] text-secondary leading-snug truncate">
                  {needsAudioFile ? "Choose audio file" : <ArtistLinks track={currentTrack} />}
                </div>
              </div>

              <button
                type="button"
                onClick={() => toggleLike(currentTrack)}
                aria-label={liked ? "Remove from Liked" : "Like Song"}
                title={liked ? "Remove from Liked" : "Like Song"}
                className={`p-1.5 rounded-full shrink-0 transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  liked
                    ? "text-rose-800"
                    : "text-muted hover:text-ink hover:bg-white/10"
                }`}
              >
                <Heart className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`} />
              </button>
            </div>

            <div className="player-options">
              {streamError && !needsAudioFile && (
                <button
                  type="button"
                  onClick={refreshCurrentStream}
                  aria-label="Refresh audio stream"
                  title={`${streamError} Click to refresh stream`}
                  className="px-2.5 py-1 rounded-full bg-white/10 border border-current/20 text-secondary text-[11px] flex items-center gap-1 transition-transform duration-150 hover:scale-105 active:scale-95 cursor-pointer shrink-0"
                >
                  <AlertCircle className="w-3.5 h-3.5" />
                  <RefreshCw className="w-3 h-3" />
                </button>
              )}

              {/* Volume Control */}
              <div className="player-volume items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={toggleMute}
                  aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}
                  title={isMuted || volume === 0 ? "Unmute" : "Mute"}
                  className="p-1 text-secondary hover:text-ink transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                >
                  {isMuted || volume === 0 ? (
                    <VolumeX className="w-4 h-4" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                </button>
                <div className="relative flex-1 h-5 flex items-center">
                  <div className="w-full h-1 rounded-full bg-[var(--track)] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-ink/85"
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

              {(offline || inCollection(currentTrack.videoId)) && (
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
                      ? "Saved on this device (click to remove)"
                      : "Download for offline playback"
                }
                className={`inline-flex p-2 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  offline
                    ? "text-emerald-800 hover:bg-white/12"
                    : downloading
                      ? "text-sky-800"
                      : "text-secondary hover:text-ink hover:bg-white/12"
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
              )}

              {/* EQ & Audio Engine Toggle */}
              <button
                type="button"
                onClick={() => setEqOpen(!isEqOpen)}
                aria-label="Equalizer and Audio Normalization"
                title="Equalizer & Audio Normalization"
                className={`inline-flex p-2 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  isEqOpen
                    ? "bg-white/20 text-ink border border-white/25"
                    : "text-secondary hover:text-ink hover:bg-white/12"
                }`}
              >
                <Sliders className="w-4 h-4" />
              </button>

              {/* Lyrics / Now Playing Toggle */}
              <button
                type="button"
                onClick={() => onExpand(true)}
                aria-label="Lyrics and Full Screen Player"
                title="Lyrics & Full Screen Player"
                className="p-2 rounded-full text-secondary hover:text-ink hover:bg-white/12 transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer"
              >
                <MessageSquareQuote className="w-4 h-4" />
              </button>

              {/* Queue Toggle */}
              <button
                type="button"
                onClick={() => setQueueOpen(!isQueueOpen)}
                aria-label="Up Next Queue"
                title="Up Next Queue"
                className={`inline-flex p-2 rounded-full transition-[transform,colors] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  isQueueOpen
                    ? "bg-white/20 text-ink border border-white/25"
                    : "text-secondary hover:text-ink hover:bg-white/12"
                }`}
              >
                <ListMusic className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="player-seek">
              <div className="player-seek-track">
                <div style={{ width: progress + "%" }} />
              </div>
              <input
                type="range"
                min={0}
                max={duration > 0 ? duration : 100}
                step={0.2}
                value={Math.min(currentTime, duration || 100)}
                onChange={(e) => seek(Number(e.target.value))}
                aria-label="Seek audio position"
                aria-valuetext={formatTime(currentTime) + " / " + formatTime(duration)}
                title={formatTime(currentTime) + " / " + formatTime(duration)}
                className="glass-range absolute inset-0 w-full"
              />
          </div>
        </div>
      </div>
    </>
  );
}
