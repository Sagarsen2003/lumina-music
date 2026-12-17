"use client";

import { collection, inCollection, isNativeTrack } from "@/lib/collection";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  AlertCircle,
  ArrowUpRight,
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
  Rewind,
  FastForward,
  Volume,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { LyricsResponse, Track } from "@/types/music";
import { useAudio, useAudioTime } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { PlayerSheet } from "./PlayerSheet";
import { APPLE_SPRING_SOFT } from "@/lib/motion";
import { formatTime, upgradeArtworkUrl } from "@/lib/format";
import { ArtworkImage, MarqueeText } from "@/components/ui/LiquidGlass";
import { TrackRow } from "@/components/TrackRow";
import { ArtistLinks } from "@/components/ArtistLinks";

type Pane = "player" | "lyrics" | "related";

interface ExpandedPlayerProps {
  pane: Pane;
  setPane: (pane: Pane) => void;
  onStartRadio?: (track: Track) => void;
}

export function ExpandedPlayer({
  onStartRadio, pane, setPane,
}: ExpandedPlayerProps) {
  const {
    currentTrack,
    activeEngine,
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
  const reduced = useReducedMotion();
  const lyricsScrollRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const userScrollingUntilRef = useRef(0);

  const trackVideoId = currentTrack && !isNativeTrack(currentTrack.videoId) ? currentTrack.videoId : "";
  const trackTitle = currentTrack?.title ?? "";
  const trackArtist = currentTrack?.artist ?? "";
  const trackAlbum = currentTrack?.album?.name ?? "";
  const trackDuration = currentTrack?.durationSeconds ?? 0;

  // Fetch synced lyrics from /api/lyrics (cached lrclib.net proxy)
  useEffect(() => {
    if (!trackVideoId || !isExpandedPlayer || pane !== "lyrics" || lyricsState?.videoId === trackVideoId) return;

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
    pane,
    lyricsState?.videoId,
    trackTitle,
    trackArtist,
    trackAlbum,
    trackDuration,
    isExpandedPlayer,
  ]);

  // Fetch related / autoplay tracks from /api/radio when Related tab is viewed
  useEffect(() => {
    if (!trackVideoId || !isExpandedPlayer) return;
    if (pane !== "related") return;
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
    pane,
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
    pane === "related" &&
    relatedState?.videoId !== trackVideoId;
  const relatedTracks =
    trackVideoId && relatedState?.videoId === trackVideoId
      ? relatedState.tracks
      : currentTrack && inCollection(currentTrack.videoId)
        ? collection.filter(track => track.videoId !== currentTrack.videoId)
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
        behavior: reduced ? "instant" : "smooth",
      });
    }
  }, [activeLineIndex, isExpandedPlayer, pane, reduced]);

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

  return (
    <AnimatePresence>
      {isExpandedPlayer && (
        <PlayerSheet key="now-playing" collapse={() => setExpandedPlayer(false)}>
          <div className="np-background" aria-hidden="true">
            <AnimatePresence initial={false}>
              <motion.div key={currentTrack.videoId} className="np-colors"
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                transition={{ duration: reduced ? 0 : .65 }}
                style={{ background: `linear-gradient(145deg, ${palette.darkVibrant}, ${palette.muted} 58%, ${palette.accent})` }}>
                <div className="np-wash" style={{ backgroundImage: `url("${highArt}")` }} />
              </motion.div>
            </AnimatePresence>
            <div className="np-tint" />
          </div>

          <header className="np-header" data-pull data-reveal>
            <button aria-label="Collapse" title="Collapse" className="np-round"
              onClick={() => setExpandedPlayer(false)}>
              <ChevronDown size={23} strokeWidth={2.5} />
            </button>
            {trackVideoId && (
              <a className="np-music-link" href={"https://music.youtube.com/watch?v=" + encodeURIComponent(trackVideoId)}
                target="_blank" rel="noreferrer" aria-label="Open in YouTube Music" title="Open in YouTube Music"
                onClick={() => { if (isPlaying) togglePlayPause(); }}>
                YouTube Music <ArrowUpRight size={14} />
              </a>
            )}
            <button aria-label="Minimize player" className="np-handle" data-pull
              onClick={() => setExpandedPlayer(false)} />
            {trackVideoId && (
              <button onClick={refreshCurrentStream} className="np-round"
                title="Refresh Direct Audio Stream" aria-label="Refresh Direct Audio Stream">
                <RefreshCw size={17} />
              </button>
            )}
          </header>

          <div className="np-stage" data-pane={pane} data-error={Boolean(streamError)}>
            {activeEngine === "youtube" && <div className="np-source" aria-hidden="true" />}
            <motion.div layout layoutDependency={pane} transition={APPLE_SPRING_SOFT}
              className="np-art-slot" data-pull>
              <div className="np-art">
                <div className="np-face" data-playing={isPlaying}>
                  <ArtworkImage eager src={currentTrack.thumbnail} alt="" className="absolute inset-0 size-full" roundedClass="" />
                  {highArt && (
                    <motion.div key={highArt} className="absolute inset-0"
                      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .35 }}>
                      <ArtworkImage eager src={highArt} alt={currentTrack.title} className="size-full" roundedClass="" />
                    </motion.div>
                  )}
                </div>
              </div>
            </motion.div>

            <motion.div className="np-info" layout="position" layoutDependency={pane} transition={APPLE_SPRING_SOFT}>
              <div className="np-meta" data-reveal>
                <div className="min-w-0 flex-1">
                  <MarqueeText text={currentTrack.title} className="np-title" />
                  <div className="np-artist">
                    <ArtistLinks track={currentTrack} onAfterNavigate={() => setExpandedPlayer(false)} />
                    {trackAlbum && <span className="truncate">&nbsp;&middot; {trackAlbum}</span>}
                  </div>
                </div>
                {trackVideoId && onStartRadio && (
                  <button onClick={() => onStartRadio(currentTrack)} className="np-round"
                    aria-label="Create Station" title="Create Station"><Radio size={18} /></button>
                )}
                <button onClick={() => toggleLike(currentTrack)} className="np-round"
                  aria-pressed={liked} aria-label={liked ? "Remove from Liked" : "Like Song"}
                  title={liked ? "Remove from Liked" : "Like Song"}>
                  <Heart size={19} fill={liked ? "currentColor" : "none"} />
                </button>
              </div>
            </motion.div>

            <motion.div className="np-controls" layout="position" layoutDependency={pane} transition={APPLE_SPRING_SOFT}>
              <div className="np-deck" data-reveal>
                {streamError && (
                  <button onClick={refreshCurrentStream} className="np-retry">
                    <AlertCircle size={15} />
                    <span className="flex-1 truncate text-left">{streamError}</span>
                    <RefreshCw size={13} /> Retry
                  </button>
                )}
                <div className="np-progress">
                  <div className="np-slider">
                    <div><span style={{ width: progress + "%" }} /></div>
                    <input type="range" min={0} max={duration || 100} step={.2}
                      value={Math.min(currentTime, duration || 100)}
                      onChange={e => seek(Number(e.target.value))}
                      aria-label="Seek position" aria-valuetext={formatTime(currentTime) + " / " + formatTime(duration)} />
                  </div>
                  <div className="flex justify-between tabular-nums">
                    <span>{formatTime(currentTime)}</span>
                    <span>-{formatTime(Math.max(0, duration - currentTime))}</span>
                  </div>
                </div>

                <div className="np-transport">
                  <button onClick={toggleShuffle} aria-pressed={isShuffled}
                    aria-label={isShuffled ? "Disable Shuffle" : "Enable Shuffle"} title="Shuffle">
                    <Shuffle size={19} />
                  </button>
                  <button onClick={previousTrack} aria-label="Previous Track" title="Previous Track">
                    <Rewind size={33} fill="currentColor" />
                  </button>
                  <button onClick={togglePlayPause} aria-label={isPlaying || isBuffering ? "Pause" : "Play"}
                    title={isPlaying ? "Pause" : "Play"} className="np-play">
                    <AnimatePresence initial={false} mode="popLayout">
                      <motion.span key={isBuffering ? "wait" : isPlaying ? "pause" : "play"}
                        initial={{ opacity: 0, scale: .7 }} animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: .7 }} transition={{ duration: .14 }}>
                        {isBuffering ? <Loader2 className="animate-spin" size={36} /> : isPlaying
                          ? <Pause size={44} fill="currentColor" />
                          : <Play size={44} fill="currentColor" />}
                      </motion.span>
                    </AnimatePresence>
                  </button>
                  <button onClick={nextTrack} aria-label="Next Track" title="Next Track">
                    <FastForward size={33} fill="currentColor" />
                  </button>
                  <button onClick={cycleRepeat} aria-label={`Repeat: ${repeatMode}`}
                    title={`Repeat: ${repeatMode}`} aria-pressed={repeatMode !== "off"}>
                    {repeatMode === "one" ? <Repeat1 size={19} /> : <Repeat size={19} />}
                  </button>
                </div>

                <div className="np-volume">
                  <button onClick={toggleMute} aria-label={isMuted || volume === 0 ? "Unmute" : "Mute"}>
                    {isMuted || volume === 0 ? <VolumeX size={18} /> : <Volume size={18} fill="currentColor" />}
                  </button>
                  <div className="np-slider">
                    <div><span style={{ width: (isMuted ? 0 : volume) * 100 + "%" }} /></div>
                    <input type="range" min={0} max={1} step={.01} value={isMuted ? 0 : volume}
                      onChange={e => setVolume(Number(e.target.value))} aria-label="Volume" />
                  </div>
                  <button aria-label="Maximum volume" onClick={() => setVolume(1)}>
                    <Volume2 size={18} fill="currentColor" />
                  </button>
                </div>
                <div className="np-actions">
                  <button onClick={() => setPane(pane === "lyrics" ? "player" : "lyrics")}
                    aria-pressed={pane === "lyrics"} title="Lyrics" aria-label="Lyrics">
                    <MessageSquareQuote size={21} />
                  </button>
                  <button onClick={() => setPane(pane === "related" ? "player" : "related")}
                    aria-pressed={pane === "related"} title="Related" aria-label="Related">
                    <Sparkles size={21} />
                  </button>
                  <button onClick={() => setEqOpen(true)} title="Equalizer & Sound Check" aria-label="Equalizer & Sound Check">
                    <Sliders size={21} />
                  </button>
                  <button onClick={() => setQueueOpen(true)} title="Open Up Next Queue" aria-label="Open Up Next Queue">
                    <ListMusic size={23} />
                  </button>
                </div>
              </div>
            </motion.div>

            {pane !== "player" && (
              <section className="np-panel" data-reveal aria-label={pane === "lyrics" ? "Song lyrics" : "Related music"}>
                {pane === "related" && (
                  <div className="flex items-center justify-between px-4 pb-2">
                    <h2 className="text-xl font-semibold">Related</h2>
                    <button onClick={toggleAutoplay} aria-pressed={isAutoplayEnabled}
                      className="inline-flex gap-2 items-center text-xs rounded-full bg-white/10 px-3 py-2">
                      <InfinityIcon size={16} /> Autoplay {isAutoplayEnabled ? "On" : "Off"}
                    </button>
                  </div>
                )}
                {/* Tab Body */}
                {pane === "lyrics" && (
                  <div
                    ref={lyricsScrollRef}
                    onWheel={() => {
                      userScrollingUntilRef.current = Date.now() + 3200;
                    }}
                    onTouchMove={() => {
                      userScrollingUntilRef.current = Date.now() + 3200;
                    }}
                    className="lyric-scroll relative flex-1 overflow-y-auto no-scrollbar px-4 sm:px-8 py-12 pb-20 space-y-5 [mask-image:linear-gradient(to_bottom,transparent_0%,black_8%,black_88%,transparent_100%)]"
                  >
                    {lyricsLoading ? (
                      <div className="h-full flex flex-col items-center justify-center gap-3 text-muted">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-sm">Fetching synced lyrics…</span>
                      </div>
                    ) : !lyricsData?.found ? (
                      <div className="h-full flex flex-col items-center justify-center text-center px-6">
                        <MessageSquareQuote className="w-10 h-10 text-muted mb-3" />
                        <p className="text-lg font-semibold text-secondary">
                          {inCollection(currentTrack.videoId) ? "Instrumental" : "Lyrics unavailable for this track"}
                        </p>
                        <p className="text-sm text-muted mt-1 max-w-sm">
                          {inCollection(currentTrack.videoId) ? "Lumina Originals" : "No lyrics were found for this recording."}
                        </p>
                      </div>
                    ) : lyricsData.instrumental ? (
                      <div className="h-full flex flex-col items-center justify-center text-center">
                        <Disc3
                          className="w-12 h-12 text-muted mb-3 animate-spin"
                          style={{ animationDuration: "8s" }}
                        />
                        <p className="text-xl font-semibold text-ink">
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

                        return (
                          <button
                            key={`${line.timeMs}-${i}`}
                            ref={(el) => {
                              lineRefs.current[i] = el;
                            }}
                            onClick={() => {
                              if (lyricsData.synced) {
                                seek(line.timeSeconds);
                              }
                            }}
                            className="lyric-line"
                            aria-current={isActive || undefined}
                            data-distance={lyricsData.synced ? Math.min(distance, 2) : undefined}
                            disabled={!lyricsData.synced}
                          >
                            {line.text}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}

                {pane === "related" && (
                  <div className="flex-1 overflow-y-auto glass-scroll p-4 space-y-1">
                    {relatedLoading ? (
                      <div className="h-full flex flex-col items-center justify-center gap-3 text-muted">
                        <Loader2 className="w-6 h-6 animate-spin" />
                        <span className="text-sm">
                          Finding smart radio tracks…
                        </span>
                      </div>
                    ) : relatedTracks.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-sm text-muted">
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
              </section>
            )}
          </div>
        </PlayerSheet>
      )}
    </AnimatePresence>
  );
}
