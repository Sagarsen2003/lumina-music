"use client";

import { isNativeTrack, inCollection } from "@/lib/collection";
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  CheckCircle2,
  Download,
  Heart,
  ListPlus,
  Loader2,
  Pause,
  Play,
  Plus,
  Radio,
} from "lucide-react";
import type { Track } from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";
import { warmStreamUrl } from "@/lib/stream-prefetch";
import { ArtworkImage } from "@/components/ui/LiquidGlass";
import { ArtistLinks } from "@/components/ArtistLinks";

interface TrackRowProps {
  track: Track;
  index?: number;
  queueContext?: Track[];
  onStartRadio?: (track: Track) => void;
  rightSlot?: React.ReactNode;
  compact?: boolean;
}

export const TrackRow = React.memo(function TrackRow({
  track,
  index,
  queueContext,
  onStartRadio,
  rightSlot,
  compact = false,
}: TrackRowProps) {
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlayPause,
    playNextInQueue,
  } = useAudio();
  const {
    isLiked,
    toggleLike,
    playlists,
    syncedPlaylists,
    addToPlaylist,
    addToSyncedPlaylist,
    isAuthenticated,
  } = useLibrary();
  const { isOffline, isDownloading, downloadTrack, removeOfflineTrack } =
    useOffline();

  const offline = isOffline(track.videoId);
  const canSave = offline || inCollection(track.videoId);
  const downloading = isDownloading(track.videoId);

  const [playlistMenuAnchor, setPlaylistMenuAnchor] = useState<{
    right: number;
    top?: number;
    bottom?: number;
  } | null>(null);
  const playlistMenuOpen = playlistMenuAnchor !== null;
  const menuRef = useRef<HTMLDivElement>(null);
  const [queuedFlash, setQueuedFlash] = useState(false);

  useEffect(() => {
    if (!playlistMenuOpen) return;
    const close = () => setPlaylistMenuAnchor(null);
    const onScroll = (e: Event) => {
      if (
        menuRef.current &&
        e.target instanceof Node &&
        menuRef.current.contains(e.target)
      ) {
        return;
      }
      close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [playlistMenuOpen]);

  const isCurrent = currentTrack?.videoId === track.videoId;
  const liked = isLiked(track.videoId);

  const handleRowPlay = () => {
    if (isCurrent) {
      togglePlayPause();
    } else {
      playTrack(track, queueContext, index);
    }
  };

  const handleQueueNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    playNextInQueue(track);
    setQueuedFlash(true);
    window.setTimeout(() => setQueuedFlash(false), 1200);
  };

  return (
    <div
      onPointerEnter={() => warmStreamUrl(track.videoId)}
      onPointerDown={() => warmStreamUrl(track.videoId)}
      onClick={handleRowPlay}
      className={`group relative flex items-center gap-3 ${
        playlistMenuOpen ? "z-30" : ""
      } ${
        compact ? "px-2.5 py-2" : "px-3.5 py-2.5"
      } rounded-2xl transition-[transform,background-color,border-color] duration-150 ease-out hover:scale-[1.006] cursor-pointer ${
        isCurrent
          ? "bg-white/[0.14] border border-white/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.28)]"
          : "hover:bg-white/[0.08] border border-transparent hover:border-white/10"
      }`}
    >
      {/* Track index or cover artwork */}
      <button type="button" aria-label={(isCurrent && isPlaying ? "Pause " : "Play ") + track.title} className="relative w-11 h-11 shrink-0 cursor-pointer">
        <ArtworkImage
          src={track.thumbnail}
          alt={track.title}
          className="w-11 h-11 shadow-md"
          roundedClass="rounded-xl"
        />
        <span
          className={`absolute inset-0 rounded-xl bg-black/50 flex items-center justify-center transition-opacity ${
            isCurrent ? "opacity-100" : "opacity-0 group-hover:opacity-100"
          }`}
        >
          {isCurrent && isPlaying ? (
            <Pause className="w-4 h-4 text-white fill-white" />
          ) : (
            <Play className="w-4 h-4 text-white fill-white ml-0.5" />
          )}
        </span>
      </button>

      {/* Title & Artist */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span
            className={`text-[14px] font-medium truncate ${
              isCurrent ? "text-ink" : "text-ink"
            }`}
          >
            {track.title}
          </span>
          {track.explicit && (
            <span className="shrink-0 px-1 py-0.2 rounded text-[9px] font-bold bg-white/15 text-secondary">
              E
            </span>
          )}
        </div>
        <div className="text-[12px] text-muted truncate mt-0.5 flex items-center gap-1">
          {isNativeTrack(track.videoId) ? track.artist : <ArtistLinks track={track} />}
          {track.album?.name && (
            <span className="truncate">· {track.album.name}</span>
          )}
        </div>
      </div>

      {/* Actions */}
      <div
        className="flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => toggleLike(track)}
          aria-label={liked ? "Remove from Liked Songs" : "Like Song"}
          title={liked ? "Remove from Liked Songs" : "Like Song"}
          className={`p-1.5 rounded-full transition-[transform,colors,opacity] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
            liked
              ? "text-rose-800 opacity-100"
              : "text-muted hover-reveal hover:text-ink"
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`} />
        </button>

        <button
          type="button"
          onClick={handleQueueNext}
          aria-label="Play Next"
          title="Play Next"
          className="hidden sm:inline-flex p-1.5 rounded-full text-muted hover-reveal hover:text-ink hover:bg-white/10 transition-[transform,colors,opacity] duration-150 hover:scale-110 active:scale-90 cursor-pointer"
        >
          {queuedFlash ? (
            <Check className="w-4 h-4 text-emerald-800" />
          ) : (
            <ListPlus className="w-4 h-4" />
          )}
        </button>

        {onStartRadio && !isNativeTrack(track.videoId) && (
          <button
            type="button"
            onClick={() => onStartRadio(track)}
            aria-label="Start Station"
            title="Start Station"
            className="hidden sm:inline-flex p-1.5 rounded-full text-muted hover-reveal hover:text-ink hover:bg-white/10 transition-[transform,colors,opacity] duration-150 hover:scale-110 active:scale-90 cursor-pointer"
          >
            <Radio className="w-4 h-4" />
          </button>
        )}

        {canSave && <button
          type="button"
          disabled={downloading}
          onClick={() => {
            if (downloading) return;
            if (offline) {
              void removeOfflineTrack(track.videoId);
            } else {
              void downloadTrack(track);
            }
          }}
          aria-label={
            downloading
              ? "Caching audio offline"
              : offline
                ? "Remove download"
                : "Download for offline playback"
          }
          title={
            downloading
              ? "Caching audio offline…"
              : offline
                ? "Saved offline (click to remove)"
                : "Download for offline playback"
          }
          className={`inline-flex p-1.5 rounded-full transition-[transform,colors,opacity] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
            offline
              ? "text-emerald-800 opacity-100"
              : downloading
                ? "text-sky-800 opacity-100"
                : "text-secondary hover:text-ink hover:bg-white/10"
          }`}
        >
          {downloading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : offline ? (
            <CheckCircle2 className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
        </button>}

        {/* Quick add to playlist & mobile actions dropdown */}
        <div className="relative">
          <button
            type="button"
            aria-label={`More options for ${track.title}`}
            onClick={(e) => {
              if (playlistMenuOpen) {
                setPlaylistMenuAnchor(null);
                return;
              }
              const rect = e.currentTarget.getBoundingClientRect();
              const spaceBelow = window.innerHeight - rect.bottom;
              const openUp = spaceBelow < 230 && rect.top > spaceBelow;
              const right = Math.max(12, window.innerWidth - rect.right);
              setPlaylistMenuAnchor(
                openUp
                  ? { right, bottom: window.innerHeight - rect.top + 8 }
                  : { right, top: rect.bottom + 8 }
              );
            }}
            title="Track options & Add to Playlist"
            className="p-1.5 rounded-full text-muted hover-reveal hover:text-ink hover:bg-white/10 transition-[transform,colors,opacity] duration-150 hover:scale-110 active:scale-90 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
          </button>

          {playlistMenuAnchor &&
            typeof document !== "undefined" &&
            createPortal(
              <>
                <div
                  className="fixed inset-0 z-[80]"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPlaylistMenuAnchor(null);
                  }}
                />
                <div
                  ref={menuRef}
                  role="menu"
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    right: `${playlistMenuAnchor.right}px`,
                    ...(playlistMenuAnchor.top !== undefined
                      ? { top: `${playlistMenuAnchor.top}px` }
                      : { bottom: `${playlistMenuAnchor.bottom}px` }),
                  }}
                  className="fixed z-[90] w-52 max-w-[calc(100vw-2rem)] max-h-[min(320px,65dvh)] overflow-y-auto glass-scroll liquid-glass-menu rounded-2xl p-1.5 shadow-2xl"
                >
                  <div className="border-b border-white/10 pb-1 mb-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        handleQueueNext(e);
                        setPlaylistMenuAnchor(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs text-left text-ink hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      <ListPlus className="w-3.5 h-3.5 text-sky-800 shrink-0" />
                      <span>Play Next</span>
                    </button>
                    {onStartRadio && !isNativeTrack(track.videoId) && (
                      <button
                        type="button"
                        onClick={() => {
                          onStartRadio(track);
                          setPlaylistMenuAnchor(null);
                        }}
                        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs text-left text-ink hover:bg-white/15 transition-colors cursor-pointer"
                      >
                        <Radio className="w-3.5 h-3.5 text-rose-800 shrink-0" />
                        <span>Start Station</span>
                      </button>
                    )}
                    {canSave && <button
                      type="button"
                      onClick={() => {
                        if (!downloading) {
                          if (offline) {
                            void removeOfflineTrack(track.videoId);
                          } else {
                            void downloadTrack(track);
                          }
                        }
                        setPlaylistMenuAnchor(null);
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs text-left text-ink hover:bg-white/15 transition-colors cursor-pointer"
                    >
                      {offline ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                      ) : (
                        <Download className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                      )}
                      <span>
                        {offline ? "Remove download" : "Download offline"}
                      </span>
                    </button>}
                  </div>

                  <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                    Add to Playlist
                  </div>
                  {playlists.length === 0 && syncedPlaylists.length === 0 ? (
                    <div className="px-2.5 py-2 text-xs text-muted">
                      No playlists yet
                    </div>
                  ) : (
                    <>
                      {playlists.map((pl) => {
                        const already = pl.tracks.some(
                          (t) => t.videoId === track.videoId
                        );
                        return (
                          <button
                            key={pl.id}
                            onClick={() => {
                              addToPlaylist(pl.id, track);
                              setPlaylistMenuAnchor(null);
                            }}
                            className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs text-left text-ink hover:bg-white/15 transition-colors cursor-pointer"
                          >
                            <span className="truncate">{pl.name}</span>
                            {already && (
                              <Check className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
                            )}
                          </button>
                        );
                      })}

                      {isAuthenticated && !isNativeTrack(track.videoId) && syncedPlaylists.length > 0 && (
                        <>
                          <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted border-t border-white/10 mt-1">
                            YouTube Sync
                          </div>
                          {syncedPlaylists.slice(0, 8).map((pl) => (
                            <button
                              key={pl.playlistId}
                              onClick={() => {
                                void addToSyncedPlaylist(pl.playlistId, track);
                                setPlaylistMenuAnchor(null);
                              }}
                              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-xl text-xs text-left text-ink hover:bg-white/15 transition-colors cursor-pointer"
                            >
                              <span className="truncate">{pl.title}</span>
                            </button>
                          ))}
                        </>
                      )}
                    </>
                  )}
                </div>
              </>,
              document.body
            )}
        </div>

        {rightSlot}

        <span className="text-[12px] text-muted font-mono tabular-nums w-10 text-right hidden sm:inline">
          {track.durationLabel && track.durationLabel !== "0:00"
            ? track.durationLabel
            : ""}
        </span>
      </div>
    </div>
  );
});
