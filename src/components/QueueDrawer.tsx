"use client";

import React, { useEffect, useMemo } from "react";
import { AnimatePresence, Reorder, motion } from "framer-motion";
import {
  GripVertical,
  Infinity as InfinityIcon,
  ListMusic,
  Pause,
  Play,
  Shuffle,
  Trash2,
  X,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { APPLE_SPRING } from "@/lib/motion";
import { ArtworkImage } from "@/components/ui/LiquidGlass";
import { ArtistLinks } from "@/components/ArtistLinks";

export function QueueDrawer() {
  const {
    currentTrack,
    currentIndex,
    upNextTracks,
    isPlaying,
    isShuffled,
    isAutoplayEnabled,
    isQueueOpen,
    setQueueOpen,
    togglePlayPause,
    toggleShuffle,
    toggleAutoplay,
    setUpcomingTracks,
    removeUpcomingAt,
    jumpToQueueIndex,
    clearUpcoming,
  } = useAudio();

  // Assign deterministic stable keys even if duplicate videoIds appear in queue
  const keyedUpcoming = useMemo(() => {
    const seen = new Map<string, number>();
    return upNextTracks.map((track) => {
      const count = (seen.get(track.videoId) ?? 0) + 1;
      seen.set(track.videoId, count);
      return {
        key: `${track.videoId}__${count}`,
        track,
      };
    });
  }, [upNextTracks]);

  useEffect(() => {
    if (!isQueueOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setQueueOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isQueueOpen, setQueueOpen]);

  return (
    <AnimatePresence>
      {isQueueOpen && (
        <>
          <motion.div
            key="queue-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setQueueOpen(false)}
            className="fixed inset-0 z-[55] bg-black/40 backdrop-blur-[2px]"
          />

          <motion.aside
            key="queue-drawer"
            role="dialog"
            aria-label="Up Next Queue"
            initial={{ x: "100%", opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "100%", opacity: 0.4 }}
            transition={APPLE_SPRING}
            className="fixed top-3 right-3 bottom-3 md:bottom-[114px] w-[min(92vw,390px)] z-[60] liquid-glass-elevated specular-shine rounded-[30px] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-white/12 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <ListMusic className="w-5 h-5 text-white/85" />
                <div>
                  <h2 className="text-base font-semibold text-white leading-tight">
                    Playing Next
                  </h2>
                  <p className="text-[11px] text-white/50">
                    Drag handles to reorder queue
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.9 }}
                  transition={APPLE_SPRING}
                  onClick={toggleAutoplay}
                  aria-label={
                    isAutoplayEnabled
                      ? "Disable Infinite Smart Autoplay"
                      : "Enable Infinite Smart Autoplay"
                  }
                  title={
                    isAutoplayEnabled
                      ? "Infinite Smart Autoplay: On"
                      : "Infinite Smart Autoplay: Off"
                  }
                  className={`p-2 rounded-full cursor-pointer ${
                    isAutoplayEnabled
                      ? "bg-sky-400/20 text-sky-200 border border-sky-300/35"
                      : "text-white/60 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <InfinityIcon className="w-4 h-4" />
                </motion.button>

                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.9 }}
                  transition={APPLE_SPRING}
                  onClick={toggleShuffle}
                  aria-label="Shuffle Upcoming"
                  title="Shuffle Upcoming"
                  className={`p-2 rounded-full cursor-pointer ${
                    isShuffled
                      ? "bg-white/20 text-white border border-white/25"
                      : "text-white/60 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <Shuffle className="w-4 h-4" />
                </motion.button>

                {upNextTracks.length > 0 && (
                  <motion.button
                    whileHover={{ scale: 1.08 }}
                    whileTap={{ scale: 0.9 }}
                    transition={APPLE_SPRING}
                    onClick={clearUpcoming}
                    aria-label="Clear Up Next"
                    title="Clear Up Next"
                    className="p-2 rounded-full text-white/60 hover:text-rose-300 hover:bg-white/10 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </motion.button>
                )}

                <motion.button
                  whileHover={{ scale: 1.08 }}
                  whileTap={{ scale: 0.9 }}
                  transition={APPLE_SPRING}
                  onClick={() => setQueueOpen(false)}
                  aria-label="Close Queue"
                  className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </motion.button>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto glass-scroll p-4 space-y-5">
              {/* Now Playing Section */}
              {currentTrack && (
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45 px-1 mb-2">
                    Now Playing
                  </div>
                  <div
                    onClick={togglePlayPause}
                    className="liquid-glass-subtle rounded-2xl p-2.5 flex items-center gap-3 cursor-pointer"
                  >
                    <div className="relative w-12 h-12 shrink-0">
                      <ArtworkImage
                        src={currentTrack.thumbnail}
                        alt={currentTrack.title}
                        className="w-12 h-12"
                        roundedClass="rounded-xl"
                      />
                      <div className="absolute inset-0 rounded-xl bg-black/40 flex items-center justify-center">
                        {isPlaying ? (
                          <Pause className="w-4 h-4 text-white fill-white" />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-white truncate">
                        {currentTrack.title}
                      </div>
                      <div className="text-xs text-white/60 truncate">
                        <ArtistLinks
                          track={currentTrack}
                          onAfterNavigate={() => setQueueOpen(false)}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Up Next Draggable List */}
              <div>
                <div className="flex items-center justify-between px-1 mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/45">
                    Up Next ({upNextTracks.length})
                  </span>
                </div>

                {upNextTracks.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/50">
                    Your Up Next queue is empty. Hover any track and click{" "}
                    <span className="text-white/80 font-medium">Play Next</span>{" "}
                    or start a Radio station.
                  </div>
                ) : (
                  <Reorder.Group
                    axis="y"
                    values={keyedUpcoming}
                    onReorder={(newItems) =>
                      setUpcomingTracks(newItems.map((item) => item.track))
                    }
                    className="space-y-1.5"
                  >
                    {keyedUpcoming.map((item, idx) => (
                      <Reorder.Item
                        key={item.key}
                        value={item}
                        whileDrag={{
                          scale: 1.03,
                          boxShadow: "0 18px 36px rgba(0,0,0,0.65)",
                        }}
                        transition={APPLE_SPRING}
                        className="group flex items-center gap-2.5 p-2 rounded-2xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/10 transition-colors"
                      >
                        <div
                          className="p-1 text-white/35 group-hover:text-white/75 cursor-grab active:cursor-grabbing shrink-0"
                          title="Drag to reorder"
                        >
                          <GripVertical className="w-4 h-4" />
                        </div>

                        <div
                          onClick={() =>
                            jumpToQueueIndex(currentIndex + 1 + idx)
                          }
                          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                        >
                          <ArtworkImage
                            src={item.track.thumbnail}
                            alt={item.track.title}
                            className="w-10 h-10 shrink-0"
                            roundedClass="rounded-lg"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[13px] font-medium text-white truncate">
                              {item.track.title}
                            </div>
                            <div className="text-[11px] text-white/55 truncate">
                              <ArtistLinks
                                track={item.track}
                                onAfterNavigate={() => setQueueOpen(false)}
                              />
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeUpcomingAt(idx)}
                          aria-label={`Remove ${item.track.title} from queue`}
                          title="Remove from queue"
                          className="p-1.5 rounded-full text-white/45 hover-reveal hover:text-rose-300 hover:bg-white/10 transition-all cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </Reorder.Item>
                    ))}
                  </Reorder.Group>
                )}
              </div>
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
