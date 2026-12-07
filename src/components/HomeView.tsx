"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, LayoutGroup, LazyMotion, domMax, m } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Disc,
  Heart,
  Library,
  Loader2,
  Pause,
  Pin,
  PinOff,
  Play,
  Radio,
  RefreshCw,
  Shuffle,
  Sparkles,
} from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  HomeSection,
  HomeSectionItem,
  PlaylistSummary,
  SearchSuggestionsResponse,
  Track,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { fetchCollectionCached, prefetchCollection } from "@/lib/collection-cache";
import { broadcastPlaybackActivity, useLiveHistory } from "@/lib/live-history";
import { warmStreamBatch, warmStreamUrl } from "@/lib/stream-prefetch";
import { APPLE_SPRING } from "@/lib/motion";
import { useSpeedDialPins, type SpeedDialEntry } from "@/lib/speed-dial";
import {
  buildForgottenFavorites,
  buildListenAgainEntries,
  buildQuickPickTracks,
  buildSpeedDialPages,
  DAILY_MIX_DEFINITIONS,
  generateDailyMixTracks,
  getMixSeedThumbnails,
  MOOD_CHIPS,
  type DailyMixDefinition,
  type MoodChip,
} from "@/lib/home-data";
import { ArtworkImage, GlassCard } from "@/components/ui/LiquidGlass";
import { ArtistLinks } from "@/components/ArtistLinks";

interface HomeViewProps {
  sections: HomeSection[];
  loading: boolean;
  onRetry: () => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenArtist: (artist: ArtistSummary) => void;
  onOpenPlaylist: (playlist: PlaylistSummary) => void;
  onOpenSyncedPlaylist: (playlist: PlaylistSummary) => void;
  onOpenLibraryPlaylist: (playlistId: string) => void;
  onStartRadio: (track: Track) => void;
  onShowToast?: (message: string) => void;
}

const MOOD_SEARCH_CACHE = new Map<string, SearchSuggestionsResponse>();

/** Renders YouTube Music's crisp frosted explicit [E] badge when applicable. */
function ExplicitBadge({ explicit }: { explicit?: boolean }) {
  if (!explicit) return null;
  return (
    <span
      title="Explicit"
      aria-label="Explicit"
      className="inline-flex items-center justify-center shrink-0 w-[15px] h-[15px] rounded-[3px] bg-white/18 border border-white/25 text-[9px] font-bold text-white/85 leading-none"
    >
      E
    </span>
  );
}

/** 4-Row × Multi-Column Track Grid matching official YouTube Music Quick Picks. */
function QuickPicksGrid({
  title,
  subtitle,
  tracks,
  currentTrackId,
  isPlaying,
  isLiked,
  onToggleLike,
  onPlayTrackWithRadio,
  onPlayAll,
}: {
  title: string;
  subtitle: string;
  tracks: Track[];
  currentTrackId: string | null;
  isPlaying: boolean;
  isLiked: (videoId: string) => boolean;
  onToggleLike: (track: Track) => void;
  onPlayTrackWithRadio: (track: Track, index: number) => void;
  onPlayAll: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollColumns = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 376, behavior: "smooth" });
  };

  if (tracks.length === 0) return null;

  return (
    <section className="carousel-section space-y-3.5">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">
            {subtitle}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white mt-0.5">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPlayAll}
            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-white hover:text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            <span>Play All</span>
          </button>

          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollColumns(-1)}
              aria-label={`Scroll ${title} left`}
              className="liquid-glass-pill p-2 rounded-full text-white/75 hover:text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollColumns(1)}
              aria-label={`Scroll ${title} right`}
              className="liquid-glass-pill p-2 rounded-full text-white/75 hover:text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="grid grid-rows-4 grid-flow-col auto-cols-[288px] sm:auto-cols-[348px] lg:auto-cols-[364px] gap-x-4 gap-y-2 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2"
      >
        {tracks.map((track, idx) => {
          const active = currentTrackId === track.videoId;
          const liked = isLiked(track.videoId);

          return (
            <div
              key={`qp-${track.videoId}`}
              role="button"
              tabIndex={0}
              onPointerEnter={() => warmStreamUrl(track.videoId)}
              onPointerDown={() => warmStreamUrl(track.videoId)}
              onClick={() => onPlayTrackWithRadio(track, idx)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPlayTrackWithRadio(track, idx);
                }
              }}
              className={`group snap-start flex items-center gap-3 px-2.5 py-2 rounded-2xl border transition-colors cursor-pointer ${
                active
                  ? "bg-white/[0.14] border-white/30"
                  : "bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.08] hover:border-white/22"
              }`}
            >
              {/* 48x48 Cover Art with Hover Play Overlay */}
              <div className="relative w-12 h-12 shrink-0">
                <ArtworkImage
                  src={track.thumbnail}
                  alt={track.title}
                  className="w-12 h-12 shadow-md"
                  roundedClass="rounded-[10px]"
                />
                <div
                  className={`absolute inset-0 rounded-[10px] bg-black/55 flex items-center justify-center transition-opacity ${
                    active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                  }`}
                >
                  {active && isPlaying ? (
                    <Pause className="w-4 h-4 text-white fill-white" />
                  ) : (
                    <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                  )}
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`text-[14px] font-semibold truncate leading-snug ${
                      active ? "text-sky-300" : "text-white"
                    }`}
                  >
                    {track.title}
                  </span>
                  <ExplicitBadge explicit={track.explicit} />
                </div>
                <div className="text-[12px] text-white/55 truncate mt-0.5">
                  <ArtistLinks track={track} />
                </div>
              </div>

              {/* Quick-like Heart */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleLike(track);
                }}
                aria-label={liked ? "Unlike song" : "Like song"}
                title={liked ? "Remove from Liked Songs" : "Like Song"}
                className={`p-1.5 rounded-full shrink-0 transition-[transform,colors,opacity] duration-150 hover:scale-110 active:scale-90 cursor-pointer ${
                  liked
                    ? "text-rose-400 opacity-100"
                    : "text-white/45 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-white"
                }`}
              >
                <Heart className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`} />
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Crisp Horizontal Liquid Glass Carousel with Square Art & Explicit [E] Badges. */
function MediaCarousel({
  title,
  subtitle,
  items,
  headerAction,
  busyId,
  enableLayout = false,
  onPlayItem,
  onSelectItem,
  onPrefetchItem,
}: {
  title: string;
  subtitle?: string;
  items: HomeSectionItem[];
  headerAction?: React.ReactNode;
  busyId?: string | null;
  enableLayout?: boolean;
  onPlayItem: (item: HomeSectionItem, index: number) => void;
  onSelectItem: (item: HomeSectionItem, index: number) => void;
  onPrefetchItem?: (item: HomeSectionItem) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * 460, behavior: "smooth" });
  };

  if (items.length === 0) return null;

  const renderCard = (item: HomeSectionItem, idx: number) => {
    const isExplicit = Boolean(item.track?.explicit || item.album?.explicit);
    const isArtist = item.kind === "artist";
    const isBusy = busyId === `${item.kind}:${item.id}`;

    const card = (
      <GlassCard
        key={enableLayout ? undefined : `car-${title}-${item.kind}-${item.id}-${idx}`}
        onPointerEnter={() => onPrefetchItem?.(item)}
        onClick={() => onSelectItem(item, idx)}
        className={`group shrink-0 snap-start p-3 cursor-pointer ${
          isArtist ? "w-[154px] text-center" : "w-[168px] sm:w-[196px]"
        }`}
      >
        <div className="relative aspect-square w-full mb-3">
          <ArtworkImage
            src={item.thumbnail}
            alt={item.title}
            className={`w-full h-full shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)] ${
              isArtist ? "border border-white/20" : ""
            }`}
            roundedClass={isArtist ? "rounded-full" : "rounded-[16px]"}
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayItem(item, idx);
            }}
            aria-label={`Play ${item.title}`}
            className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 transition-all shadow-xl hover:scale-105 cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="w-4 h-4 text-white animate-spin" />
            ) : (
              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[14px] font-semibold text-white truncate leading-snug">
            {item.title}
          </span>
          <ExplicitBadge explicit={isExplicit} />
        </div>
        <div className="text-[12px] text-white/55 truncate mt-0.5 flex items-center gap-1 min-w-0">
          {item.kind === "song" && item.track ? (
            <ArtistLinks track={item.track} />
          ) : item.kind === "album" && item.album ? (
            <>
              <ArtistLinks
                artistName={item.album.artist}
                thumbnail={item.thumbnail}
              />
              {item.album.year ? (
                <span className="shrink-0">· {item.album.year}</span>
              ) : null}
            </>
          ) : (
            <span className="truncate">{item.subtitle}</span>
          )}
        </div>
      </GlassCard>
    );

    if (!enableLayout) return card;

    return (
      <m.div
        layout
        transition={APPLE_SPRING}
        key={`car-${title}-${item.kind}-${item.id}`}
        className="shrink-0 snap-start"
      >
        {card}
      </m.div>
    );
  };

  return (
    <section className="carousel-section space-y-3.5">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-white/55 mt-0.5 truncate">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {headerAction}
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollBy(-1)}
              aria-label={`Scroll ${title} left`}
              className="liquid-glass-pill p-2 rounded-full text-white/75 hover:text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              aria-label={`Scroll ${title} right`}
              className="liquid-glass-pill p-2 rounded-full text-white/75 hover:text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {enableLayout ? (
        <LayoutGroup id={`carousel-${title}`}>
          <div
            ref={scrollerRef}
            className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
          >
            {items.map((item, idx) => renderCard(item, idx))}
          </div>
        </LayoutGroup>
      ) : (
        <div
          ref={scrollerRef}
          className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
        >
          {items.map((item, idx) => renderCard(item, idx))}
        </div>
      )}
    </section>
  );
}

/** YouTube Music Home Tab replicated in Apple "Liquid Glass 27". */
export function HomeView({
  sections,
  loading,
  onRetry,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  onOpenSyncedPlaylist,
  onOpenLibraryPlaylist,
  onStartRadio,
  onShowToast,
}: HomeViewProps) {
  const {
    currentTrack,
    isPlaying,
    palette,
    playTrack,
    playQueue,
    togglePlayPause,
    setUpcomingTracks,
  } = useAudio();
  const {
    likedSongs,
    syncedLikedSongs,
    playlists,
    mergedRecentlyPlayed,
    listenAgain,
    syncedPlaylists,
    personalMixes,
    savedAlbums,
    subscribedArtists,
    ytmConnected,
    isAuthenticated,
    userEmail,
    isLiked,
    toggleLike,
  } = useLibrary();

  const { entries: liveHistory, liveTracks, latestTrack: latestLiveTrack } =
    useLiveHistory();
  const speedDialScope = userEmail ? userEmail.toLowerCase() : "guest";
  const { pinnedEntries, pinnedKeySet, togglePin } =
    useSpeedDialPins(speedDialScope);

  // Combine timestamp-ordered live tracks ahead of fallback persisted history
  const effectiveRecentTracks = useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const track of [...liveTracks, ...mergedRecentlyPlayed]) {
      if (!track?.videoId || seen.has(track.videoId)) continue;
      seen.add(track.videoId);
      out.push(track);
      if (out.length >= 25) break;
    }
    return out;
  }, [liveTracks, mergedRecentlyPlayed]);

  const latestSeedTrack = useMemo(
    () => latestLiveTrack ?? mergedRecentlyPlayed[0] ?? null,
    [latestLiveTrack, mergedRecentlyPlayed]
  );

  // Mood filter state
  const [activeMood, setActiveMood] = useState<MoodChip>("All");
  const [moodResponse, setMoodResponse] = useState<{
    mood: string;
    data: SearchSuggestionsResponse | null;
    error: boolean;
  } | null>(null);

  // Speed Dial pagination, swipe & context-menu state
  const [speedDialPage, setSpeedDialPage] = useState(0);
  const [pageDir, setPageDir] = useState<1 | -1>(1);
  const touchStartXRef = useRef<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    entry: SpeedDialEntry;
    x: number;
    y: number;
  } | null>(null);

  // Async play/mix spinners & Forgottens reshuffle seed
  const [busyPlayKey, setBusyPlayKey] = useState<string | null>(null);
  const [busyMixId, setBusyMixId] = useState<string | null>(null);
  const [forgottenSeed, setForgottenSeed] = useState(0);

  // Background re-seeding state for Quick Picks & My Supermix
  const [seededQuickPicks, setSeededQuickPicks] = useState<{
    seedVideoId: string;
    seedTitle: string;
    seedArtist: string;
    tracks: Track[];
  } | null>(null);
  const [supermixSeedInfo, setSupermixSeedInfo] = useState<{
    seedVideoId: string;
    seedArtist: string;
    tracks: Track[];
  } | null>(null);

  const reSeedSnapshotRef = useRef<{
    effectiveRecentTracks: Track[];
    likedSongs: Track[];
  }>({ effectiveRecentTracks, likedSongs });
  useEffect(() => {
    reSeedSnapshotRef.current = { effectiveRecentTracks, likedSongs };
  }, [effectiveRecentTracks, likedSongs]);

  const lastSeededVideoRef = useRef<string | null>(null);
  useEffect(() => {
    const seed = latestSeedTrack;
    if (!seed?.videoId) return;
    if (lastSeededVideoRef.current === seed.videoId) return;
    lastSeededVideoRef.current = seed.videoId;

    let cancelled = false;
    const radioQuery = `${seed.title} ${seed.artist}`.trim();
    fetch(
      `/api/radio?videoId=${encodeURIComponent(seed.videoId)}&q=${encodeURIComponent(radioQuery)}`
    )
      .then((res) =>
        res.ok ? (res.json() as Promise<{ tracks?: Track[] }>) : { tracks: [] }
      )
      .then((data) => {
        if (cancelled) return;
        const radioTracks = (data.tracks ?? []).filter(
          (t) =>
            Boolean(t?.videoId && t?.title?.trim()) &&
            !t.thumbnail?.includes("meh_mini")
        );
        if (radioTracks.length >= 4) {
          setSeededQuickPicks({
            seedVideoId: seed.videoId,
            seedTitle: seed.title,
            seedArtist: seed.artist,
            tracks: radioTracks,
          });
          warmStreamBatch(radioTracks.slice(0, 4).map((t) => t.videoId));
        }

        const snap = reSeedSnapshotRef.current;
        const recentSeeds = [
          seed,
          ...snap.effectiveRecentTracks.filter(
            (t) => t.videoId !== seed.videoId
          ),
        ];
        return generateDailyMixTracks(DAILY_MIX_DEFINITIONS[0], {
          mergedRecentlyPlayed: recentSeeds,
          likedSongs: snap.likedSongs,
          quickPickTracks:
            radioTracks.length > 0 ? radioTracks : snap.effectiveRecentTracks,
        }).then((supermixTracks) => {
          if (!cancelled && supermixTracks.length > 0) {
            setSupermixSeedInfo({
              seedVideoId: seed.videoId,
              seedArtist: seed.artist,
              tracks: supermixTracks,
            });
          }
        });
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [latestSeedTrack]);

  // Keep a ref synced to currentTrack.videoId to discard stale radio appends
  const activeVideoIdRef = useRef<string | null>(currentTrack?.videoId ?? null);
  useEffect(() => {
    activeVideoIdRef.current = currentTrack?.videoId ?? null;
  }, [currentTrack?.videoId]);

  // Dismiss Speed Dial context menu on Escape or window scroll/click
  useEffect(() => {
    if (!contextMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setContextMenu(null);
    };
    const closeMenu = () => setContextMenu(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", closeMenu);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", closeMenu);
    };
  }, [contextMenu]);

  // Pre-warm top visible streams
  useEffect(() => {
    const ids: string[] = [];
    for (const r of mergedRecentlyPlayed.slice(0, 3)) {
      ids.push(r.videoId);
    }
    for (const sec of sections) {
      for (const item of sec.items) {
        if (item.kind === "song" && item.track) {
          ids.push(item.track.videoId);
          if (ids.length >= 8) break;
        }
      }
      if (ids.length >= 8) break;
    }
    if (ids.length > 0) warmStreamBatch(ids);
  }, [sections, mergedRecentlyPlayed]);

  // Derived collections for Home sections
  const speedDialPages = useMemo(
    () =>
      buildSpeedDialPages({
        pinnedEntries,
        liveHistory,
        mergedRecentlyPlayed: effectiveRecentTracks,
        likedSongs,
        subscribedArtists,
        syncedPlaylists,
        personalMixes,
        localPlaylists: playlists,
        savedAlbums,
        sections,
      }),
    [
      pinnedEntries,
      liveHistory,
      effectiveRecentTracks,
      likedSongs,
      subscribedArtists,
      syncedPlaylists,
      personalMixes,
      playlists,
      savedAlbums,
      sections,
    ]
  );

  const safeSpeedDialPage =
    speedDialPages.length > 0
      ? Math.min(speedDialPage, speedDialPages.length - 1)
      : 0;
  const currentSpeedDialItems = useMemo(
    () => speedDialPages[safeSpeedDialPage] ?? [],
    [speedDialPages, safeSpeedDialPage]
  );

  const listenAgainEntries = useMemo(
    () =>
      buildListenAgainEntries({
        liveHistory,
        mergedRecentlyPlayed: effectiveRecentTracks,
        listenAgain,
        sections,
      }),
    [liveHistory, effectiveRecentTracks, listenAgain, sections]
  );

  const listenAgainCarouselItems = useMemo<HomeSectionItem[]>(
    () =>
      listenAgainEntries.map((entry) => ({
        kind:
          entry.kind === "synced-playlist" ? "playlist" : entry.kind,
        id: entry.id,
        title: entry.title,
        subtitle: entry.subtitle,
        thumbnail: entry.thumbnail,
        track: entry.track,
        album: entry.album,
        playlist: entry.playlist,
      })),
    [listenAgainEntries]
  );

  const syncedPlaylistIdSet = useMemo(
    () =>
      new Set([
        ...syncedPlaylists.map((p) => p.playlistId.replace(/^VL/, "")),
        ...personalMixes.map((p) => p.playlistId.replace(/^VL/, "")),
        ...liveHistory
          .filter((e) => e.kind === "synced-playlist")
          .map((e) => e.id.replace(/^VL/, "")),
      ]),
    [liveHistory, personalMixes, syncedPlaylists]
  );

  const quickPickTracks = useMemo(
    () =>
      buildQuickPickTracks({
        sections,
        mergedRecentlyPlayed: effectiveRecentTracks,
        likedSongs,
        seededRadioTracks: seededQuickPicks?.tracks,
      }),
    [sections, effectiveRecentTracks, likedSongs, seededQuickPicks]
  );

  const forgottenFavorites = useMemo(
    () =>
      buildForgottenFavorites({
        syncedLikedSongs,
        likedSongs,
        mergedRecentlyPlayed: effectiveRecentTracks,
        sections,
        shuffleSeed: forgottenSeed,
      }),
    [
      syncedLikedSongs,
      likedSongs,
      effectiveRecentTracks,
      sections,
      forgottenSeed,
    ]
  );

  const newReleasesSection = useMemo(() => {
    const byId = sections.find((s) => s.id === "new-releases");
    if (byId) return byId;
    return sections.find((s) => /new\s*(release|album)/i.test(s.title)) ?? null;
  }, [sections]);

  const trendingChartsSection = useMemo(() => {
    const byId = sections.find((s) => s.id === "trending-charts");
    if (byId) return byId;
    return sections.find((s) => /chart|trending|top\s*songs/i.test(s.title)) ?? null;
  }, [sections]);

  const extraSections = useMemo(() => {
    const reservedIds = new Set(
      [newReleasesSection?.id, trendingChartsSection?.id].filter(Boolean)
    );
    return sections.filter((sec) => {
      if (reservedIds.has(sec.id)) return false;
      if (/^(?:quick\s*picks|listen\s*again|recently\s*played)$/i.test(sec.title.trim())) {
        return false;
      }
      return sec.items.length > 0;
    });
  }, [sections, newReleasesSection?.id, trendingChartsSection?.id]);

  // Spotlight card shown beside Speed Dial 3x3 grid on wide screens
  const speedDialSpotlight = useMemo(() => {
    if (currentTrack) {
      return {
        key: `song:${currentTrack.videoId}`,
        kind: "song" as const,
        id: currentTrack.videoId,
        title: currentTrack.title,
        subtitle: currentTrack.artist,
        thumbnail: currentTrack.thumbnailHigh || currentTrack.thumbnail,
        explicit: currentTrack.explicit,
        track: currentTrack,
      } satisfies SpeedDialEntry;
    }
    return currentSpeedDialItems[0] ?? null;
  }, [currentTrack, currentSpeedDialItems]);

  const moodReqIdRef = useRef(0);

  // Handle Mood selection + /api/search?q=<mood>+music
  const handleSelectMood = useCallback(
    async (mood: MoodChip, forceRetry = false) => {
      if (mood === "All" || (!forceRetry && mood === activeMood)) {
        moodReqIdRef.current += 1;
        setActiveMood("All");
        return;
      }
      const reqId = ++moodReqIdRef.current;
      setActiveMood(mood);

      const cached = forceRetry ? undefined : MOOD_SEARCH_CACHE.get(mood);
      if (cached) {
        setMoodResponse({ mood, data: cached, error: false });
        return;
      }
      if (forceRetry) {
        setMoodResponse(null);
      }

      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(`${mood} music`)}`
        );
        if (!res.ok) throw new Error("Mood search failed");
        const data = (await res.json()) as SearchSuggestionsResponse;
        if (moodReqIdRef.current !== reqId) return;
        MOOD_SEARCH_CACHE.set(mood, data);
        setMoodResponse({ mood, data, error: false });
        if (data.songs?.length) {
          warmStreamBatch(data.songs.slice(0, 6).map((t) => t.videoId));
        }
      } catch {
        if (moodReqIdRef.current !== reqId) return;
        setMoodResponse({ mood, data: null, error: true });
      }
    },
    [activeMood]
  );

  // Quick Picks playback + related radio queue appending
  const handlePlayQuickPickWithRadio = useCallback(
    (track: Track, idx: number, sourceList: Track[]) => {
      if (currentTrack?.videoId === track.videoId) {
        togglePlayPause();
        return;
      }

      const remaining = [
        ...sourceList.slice(idx + 1),
        ...sourceList.slice(0, idx),
      ];
      playQueue([track, ...remaining], 0);
      activeVideoIdRef.current = track.videoId;

      fetch(`/api/radio?videoId=${encodeURIComponent(track.videoId)}`)
        .then((res) =>
          res.ok
            ? (res.json() as Promise<{ tracks?: Track[] }>)
            : { tracks: [] }
        )
        .then((data) => {
          if (activeVideoIdRef.current !== track.videoId) return;
          const existingIds = new Set([
            track.videoId,
            ...remaining.map((t) => t.videoId),
          ]);
          const related = (data.tracks ?? [])
            .filter((t) => !existingIds.has(t.videoId))
            .slice(0, 12);
          if (related.length > 0) {
            setUpcomingTracks([...remaining, ...related]);
          }
        })
        .catch(() => {});
    },
    [currentTrack?.videoId, playQueue, setUpcomingTracks, togglePlayPause]
  );

  // Speed Dial direct playback without leaving Home
  const handlePlaySpeedDialEntry = useCallback(
    async (entry: SpeedDialEntry) => {
      if (entry.kind === "song" && entry.track) {
        if (currentTrack?.videoId === entry.track.videoId) {
          togglePlayPause();
          return;
        }
        const songPool = speedDialPages
          .flat()
          .map((item) => item.track)
          .filter((t): t is Track => Boolean(t));
        playTrack(entry.track, songPool.length > 0 ? songPool : [entry.track]);
        return;
      }

      const busyKey = entry.key;
      setBusyPlayKey(busyKey);
      try {
        const fetchType =
          entry.kind === "synced-playlist"
            ? "synced-playlist"
            : entry.kind === "album"
              ? "album"
              : entry.kind === "artist"
                ? "artist"
                : "playlist";
        const payload = await fetchCollectionCached(fetchType, entry.id);
        if (payload?.tracks && payload.tracks.length > 0) {
          if (entry.kind === "album" && entry.album) {
            broadcastPlaybackActivity({
              kind: "album",
              album: entry.album,
              seedTrack: payload.tracks[0],
            });
          } else if (
            (entry.kind === "playlist" || entry.kind === "synced-playlist") &&
            entry.playlist
          ) {
            broadcastPlaybackActivity({
              kind: entry.kind,
              playlist: entry.playlist,
              seedTrack: payload.tracks[0],
            });
          }
          playQueue(payload.tracks, 0);
          onShowToast?.(`Playing ${entry.title}`);
        } else {
          // Fallback: resolve playable tracks via search if collection returned empty
          const searchRes = await fetch(
            `/api/search?q=${encodeURIComponent(entry.title)}`
          ).catch(() => null);
          const searchData = searchRes?.ok
            ? ((await searchRes.json()) as { songs?: Track[] })
            : null;
          const fallbackTracks = searchData?.songs ?? [];
          if (fallbackTracks.length > 0) {
            playQueue(fallbackTracks, 0);
            onShowToast?.(`Playing ${entry.title}`);
          } else {
            onShowToast?.(`No playable tracks found in ${entry.title}`);
          }
        }
      } finally {
        setBusyPlayKey((prev) => (prev === busyKey ? null : prev));
      }
    },
    [
      currentTrack?.videoId,
      onShowToast,
      playQueue,
      playTrack,
      speedDialPages,
      togglePlayPause,
    ]
  );

  // Daily Mix 25-track dynamic generator
  const handlePlayDailyMix = useCallback(
    async (mix: DailyMixDefinition) => {
      if (busyMixId) return;
      if (
        mix.id === "supermix" &&
        supermixSeedInfo &&
        supermixSeedInfo.seedVideoId === latestSeedTrack?.videoId &&
        supermixSeedInfo.tracks.length > 0
      ) {
        playQueue(supermixSeedInfo.tracks, 0);
        onShowToast?.(
          `Playing ${mix.title} · ${supermixSeedInfo.tracks.length} tracks`
        );
        return;
      }

      setBusyMixId(mix.id);
      onShowToast?.(`Building ${mix.title}…`);
      try {
        const tracks = await generateDailyMixTracks(mix, {
          mergedRecentlyPlayed: effectiveRecentTracks,
          likedSongs,
          quickPickTracks,
        });
        if (tracks.length > 0) {
          playQueue(tracks, 0);
          onShowToast?.(`Playing ${mix.title} · ${tracks.length} tracks`);
        } else {
          onShowToast?.(`Couldn't seed ${mix.title} yet — play a song first`);
        }
      } finally {
        setBusyMixId(null);
      }
    },
    [
      busyMixId,
      effectiveRecentTracks,
      latestSeedTrack?.videoId,
      likedSongs,
      onShowToast,
      playQueue,
      quickPickTracks,
      supermixSeedInfo,
    ]
  );

  // Speed Dial pagination controls
  const changeSpeedDialPage = useCallback(
    (nextPage: number) => {
      if (speedDialPages.length <= 1) return;
      const bounded = Math.max(
        0,
        Math.min(nextPage, speedDialPages.length - 1)
      );
      if (bounded === safeSpeedDialPage) return;
      setPageDir(bounded > safeSpeedDialPage ? 1 : -1);
      setSpeedDialPage(bounded);
    },
    [safeSpeedDialPage, speedDialPages.length]
  );

  const handleTogglePin = useCallback(
    (entry: SpeedDialEntry) => {
      const pinned = togglePin(entry);
      onShowToast?.(
        pinned
          ? `Pinned "${entry.title}" to Speed Dial`
          : `Removed "${entry.title}" from Speed Dial`
      );
    },
    [onShowToast, togglePin]
  );

  // Helper to play a carousel item directly via hover play button
  const handlePlayCarouselItem = useCallback(
    async (item: HomeSectionItem, siblings: HomeSectionItem[], idx: number) => {
      if (item.kind === "song" && item.track) {
        const siblingTracks = siblings
          .map((s) => s.track)
          .filter((t): t is Track => Boolean(t));
        playQueue(
          siblingTracks.length > 0 ? siblingTracks : [item.track],
          siblingTracks.length > 0 ? Math.max(0, siblingTracks.findIndex((t) => t.videoId === item.track!.videoId)) : 0
        );
        return;
      }

      const key = `${item.kind}:${item.id}`;
      setBusyPlayKey(key);
      try {
        const isSyncedPl =
          item.kind === "playlist" &&
          syncedPlaylistIdSet.has(item.id.replace(/^VL/, ""));
        const payload = await fetchCollectionCached(
          item.kind === "artist"
            ? "artist"
            : item.kind === "album"
              ? "album"
              : isSyncedPl
                ? "synced-playlist"
                : "playlist",
          item.id
        );
        if (payload?.tracks && payload.tracks.length > 0) {
          if (item.kind === "album" && item.album) {
            broadcastPlaybackActivity({
              kind: "album",
              album: item.album,
              seedTrack: payload.tracks[0],
            });
          } else if (item.kind === "playlist" && item.playlist) {
            broadcastPlaybackActivity({
              kind: isSyncedPl ? "synced-playlist" : "playlist",
              playlist: item.playlist,
              seedTrack: payload.tracks[0],
            });
          }
          playQueue(payload.tracks, 0);
          onShowToast?.(`Playing ${item.title}`);
        } else if (item.kind === "album" && item.album) {
          onOpenAlbum(item.album);
        } else if (item.kind === "playlist" && item.playlist) {
          if (isSyncedPl) {
            onOpenSyncedPlaylist(item.playlist);
          } else {
            onOpenPlaylist(item.playlist);
          }
        }
      } finally {
        setBusyPlayKey((prev) => (prev === key ? null : prev));
        void idx;
      }
    },
    [onOpenAlbum, onOpenPlaylist, onOpenSyncedPlaylist, onShowToast, playQueue, syncedPlaylistIdSet]
  );

  const handleSelectCarouselItem = useCallback(
    (item: HomeSectionItem, siblings: HomeSectionItem[]) => {
      if (item.kind === "song" && item.track) {
        const siblingTracks = siblings
          .map((s) => s.track)
          .filter((t): t is Track => Boolean(t));
        playTrack(
          item.track,
          siblingTracks.length > 0 ? siblingTracks : [item.track]
        );
        return;
      }
      if (item.kind === "album" && item.album) {
        onOpenAlbum(item.album);
        return;
      }
      if (item.kind === "playlist" && item.playlist) {
        if (syncedPlaylistIdSet.has(item.id.replace(/^VL/, ""))) {
          onOpenSyncedPlaylist(item.playlist);
        } else {
          onOpenPlaylist(item.playlist);
        }
        return;
      }
      if (item.kind === "artist" && item.artist) {
        onOpenArtist(item.artist);
      }
    },
    [onOpenAlbum, onOpenArtist, onOpenPlaylist, onOpenSyncedPlaylist, playTrack, syncedPlaylistIdSet]
  );

  const handlePrefetchCarouselItem = useCallback((item: HomeSectionItem) => {
    if (item.kind === "song" && item.track) {
      warmStreamUrl(item.track.videoId);
    } else if (item.kind === "album" && item.album) {
      prefetchCollection("album", item.album.browseId);
    } else if (item.kind === "playlist" && item.playlist) {
      prefetchCollection("playlist", item.playlist.playlistId);
    } else if (item.kind === "artist" && item.artist) {
      prefetchCollection("artist", item.artist.browseId);
    }
  }, []);

  // Quick-play for "From your library"
  const handleQuickPlayLibraryPlaylist = useCallback(
    async (
      source:
        | { kind: "liked" }
        | { kind: "local"; id: string; title: string; tracks: Track[] }
        | { kind: "synced"; playlist: PlaylistSummary }
    ) => {
      if (source.kind === "liked") {
        if (likedSongs.length > 0) {
          playQueue(likedSongs, 0);
        } else {
          onOpenLibraryPlaylist("liked");
        }
        return;
      }
      if (source.kind === "local") {
        if (source.tracks.length > 0) {
          playQueue(source.tracks, 0);
        } else {
          onOpenLibraryPlaylist(source.id);
        }
        return;
      }

      const key = `lib-sync:${source.playlist.playlistId}`;
      setBusyPlayKey(key);
      try {
        const payload = await fetchCollectionCached(
          "synced-playlist",
          source.playlist.playlistId
        );
        if (payload?.tracks && payload.tracks.length > 0) {
          playQueue(payload.tracks, 0);
          onShowToast?.(`Playing ${source.playlist.title}`);
        } else {
          onOpenSyncedPlaylist(source.playlist);
        }
      } finally {
        setBusyPlayKey((prev) => (prev === key ? null : prev));
      }
    },
    [likedSongs, onOpenLibraryPlaylist, onOpenSyncedPlaylist, onShowToast, playQueue]
  );

  const renderExtraSection = useCallback(
    (section: HomeSection) => {
      const sectionTracks =
        section.layout === "quick-picks"
          ? section.items
              .map((item) => item.track)
              .filter((t): t is Track => Boolean(t))
          : [];

      if (section.layout === "quick-picks" && sectionTracks.length >= 4) {
        return (
          <QuickPicksGrid
            key={section.id}
            title={section.title}
            subtitle={section.subtitle || "Start radio based on a song"}
            tracks={sectionTracks}
            currentTrackId={currentTrack?.videoId ?? null}
            isPlaying={isPlaying}
            isLiked={isLiked}
            onToggleLike={toggleLike}
            onPlayTrackWithRadio={(track, idx) =>
              handlePlayQuickPickWithRadio(track, idx, sectionTracks)
            }
            onPlayAll={() => playQueue(sectionTracks, 0)}
          />
        );
      }

      return (
        <MediaCarousel
          key={section.id}
          title={section.title}
          subtitle={section.subtitle}
          items={section.items}
          busyId={busyPlayKey}
          onPlayItem={(item, idx) =>
            void handlePlayCarouselItem(item, section.items, idx)
          }
          onSelectItem={(item) => handleSelectCarouselItem(item, section.items)}
          onPrefetchItem={handlePrefetchCarouselItem}
        />
      );
    },
    [
      busyPlayKey,
      currentTrack?.videoId,
      handlePlayCarouselItem,
      handlePlayQuickPickWithRadio,
      handlePrefetchCarouselItem,
      handleSelectCarouselItem,
      isLiked,
      isPlaying,
      playQueue,
      toggleLike,
    ]
  );

  // Mood view resolved payload
  const moodLoading =
    activeMood !== "All" && moodResponse?.mood !== activeMood;
  const activeMoodData =
    activeMood !== "All" && moodResponse?.mood === activeMood
      ? moodResponse.data
      : null;
  const activeMoodError =
    activeMood !== "All" &&
    moodResponse?.mood === activeMood &&
    moodResponse.error;

  const libraryScrollerRef = useRef<HTMLDivElement>(null);

  return (
    <LazyMotion features={domMax}>
    <div className="space-y-8">
      {/* 1. Top Mood & Activity Filter Chips (shared layoutId="activeMoodChip") */}
      <div
        role="tablist"
        aria-label="Mood and activity filters"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1"
      >
        {MOOD_CHIPS.map((mood) => {
          const isActive = activeMood === mood;
          return (
            <button
              key={mood}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => void handleSelectMood(mood)}
              className={`relative px-4 py-2 rounded-full text-[13px] whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? "font-semibold text-white"
                  : "font-medium bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.12] text-white/75 hover:text-white"
              }`}
            >
              {isActive && (
                <m.span
                  layoutId="activeMoodChip"
                  transition={APPLE_SPRING}
                  className="absolute inset-0 rounded-full bg-gradient-to-b from-white/28 via-sky-400/18 to-white/10 border border-white/45 shadow-[0_0_22px_rgba(56,189,248,0.32),inset_0_1px_0_rgba(255,255,255,0.58)]"
                />
              )}
              <span className="relative z-10">{mood}</span>
            </button>
          );
        })}
      </div>

      {/* Smooth Switching Between Mood View and Main Home Feed */}
      {activeMood !== "All" ? (
        <div
          key={`mood-feed-${activeMood}`}
          className="space-y-9 tab-fade-in"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300/80">
                Mood &amp; Activity Filter
              </p>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-0.5">
                {activeMood} Music
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void handleSelectMood("All")}
              className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-white/85 hover:text-white cursor-pointer"
            >
              Reset to All
            </button>
          </div>

            {moodLoading ? (
              <div className="space-y-7">
                <div className="grid grid-rows-4 grid-flow-col auto-cols-[288px] sm:auto-cols-[310px] gap-4 overflow-hidden">
                  {Array.from({ length: 8 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-3 p-2 rounded-2xl bg-white/[0.04] border border-white/10"
                    >
                      <div className="w-12 h-12 rounded-[10px] ytm-shimmer shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-3/4 rounded ytm-shimmer" />
                        <div className="h-3 w-1/2 rounded ytm-shimmer" />
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-4 overflow-hidden">
                  {Array.from({ length: 5 }).map((_, idx) => (
                    <div key={idx} className="w-[180px] shrink-0 space-y-2.5">
                      <div className="aspect-square rounded-[18px] ytm-shimmer" />
                      <div className="h-3.5 w-4/5 rounded ytm-shimmer" />
                      <div className="h-3 w-1/2 rounded ytm-shimmer" />
                    </div>
                  ))}
                </div>
              </div>
            ) : activeMoodError || !activeMoodData ? (
              <div className="liquid-glass rounded-[28px] p-10 text-center space-y-3">
                <Sparkles className="w-8 h-8 text-white/50 mx-auto" />
                <p className="text-sm text-white/65">
                  Unable to load {activeMood} playlists right now.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    MOOD_SEARCH_CACHE.delete(activeMood);
                    void handleSelectMood(activeMood, true);
                  }}
                  className="liquid-glass-pill px-5 py-2 rounded-full text-xs font-semibold text-white cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            ) : (
              <>
                <QuickPicksGrid
                  title={`${activeMood} Quick Picks`}
                  subtitle="Start radio based on mood tracks"
                  tracks={activeMoodData.songs}
                  currentTrackId={currentTrack?.videoId ?? null}
                  isPlaying={isPlaying}
                  isLiked={isLiked}
                  onToggleLike={toggleLike}
                  onPlayTrackWithRadio={(track, idx) =>
                    handlePlayQuickPickWithRadio(
                      track,
                      idx,
                      activeMoodData.songs
                    )
                  }
                  onPlayAll={() => playQueue(activeMoodData.songs, 0)}
                />

                <MediaCarousel
                  title={`${activeMood} Playlists`}
                  subtitle={`Curated mixes for ${activeMood.toLowerCase()} vibes`}
                  items={activeMoodData.playlists.map((pl) => ({
                    kind: "playlist" as const,
                    id: pl.playlistId,
                    title: pl.title,
                    subtitle: pl.author || "Playlist",
                    thumbnail: pl.thumbnail,
                    playlist: pl,
                  }))}
                  busyId={busyPlayKey}
                  onPlayItem={(item, idx) =>
                    void handlePlayCarouselItem(item, [], idx)
                  }
                  onSelectItem={(item) => handleSelectCarouselItem(item, [])}
                  onPrefetchItem={handlePrefetchCarouselItem}
                />

                <MediaCarousel
                  title={`${activeMood} Albums & EPs`}
                  items={activeMoodData.albums.map((album) => ({
                    kind: "album" as const,
                    id: album.browseId,
                    title: album.title,
                    subtitle: album.year
                      ? `${album.artist} · ${album.year}`
                      : album.artist,
                    thumbnail: album.thumbnail,
                    album,
                  }))}
                  busyId={busyPlayKey}
                  onPlayItem={(item, idx) =>
                    void handlePlayCarouselItem(item, [], idx)
                  }
                  onSelectItem={(item) => handleSelectCarouselItem(item, [])}
                  onPrefetchItem={handlePrefetchCarouselItem}
                />

                {activeMoodData.artists.length > 0 && (
                  <MediaCarousel
                    title={`${activeMood} Artists`}
                    items={activeMoodData.artists.map((artist) => ({
                      kind: "artist" as const,
                      id: artist.browseId,
                      title: artist.name,
                      subtitle: "Artist",
                      thumbnail: artist.thumbnail,
                      artist,
                    }))}
                    busyId={busyPlayKey}
                    onPlayItem={(item, idx) =>
                      void handlePlayCarouselItem(item, [], idx)
                    }
                    onSelectItem={(item) => handleSelectCarouselItem(item, [])}
                    onPrefetchItem={handlePrefetchCarouselItem}
                  />
                )}
              </>
            )}
          </div>
        ) : loading && sections.length === 0 ? (
          /* Skeleton Shimmer Loading View */
          <div
            key="home-skeleton"
            className="space-y-9 tab-fade-in"
          >
            {/* Speed Dial 3x3 Shimmer */}
            <div className="space-y-3.5">
              <div className="w-36 h-7 rounded-lg ytm-shimmer" />
              <div className="liquid-glass rounded-[30px] p-4 sm:p-5 flex flex-col lg:flex-row gap-6">
                <div className="w-full lg:w-[376px] xl:w-[465px] 2xl:w-[515px] grid grid-cols-3 gap-3">
                  {Array.from({ length: 9 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="aspect-square rounded-[18px] ytm-shimmer"
                    />
                  ))}
                </div>
                <div className="hidden lg:block flex-1 rounded-[22px] ytm-shimmer min-h-[280px]" />
              </div>
            </div>

            {/* Quick Picks 4-row Shimmer */}
            <div className="space-y-3.5">
              <div className="w-44 h-7 rounded-lg ytm-shimmer" />
              <div className="grid grid-rows-4 grid-flow-col auto-cols-[288px] sm:auto-cols-[330px] gap-3 overflow-hidden">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-3 p-2 rounded-2xl bg-white/[0.04]"
                  >
                    <div className="w-12 h-12 rounded-[10px] ytm-shimmer shrink-0" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-3/4 rounded ytm-shimmer" />
                      <div className="h-3 w-1/2 rounded ytm-shimmer" />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Carousels Shimmer */}
            <div className="space-y-3.5">
              <div className="w-48 h-7 rounded-lg ytm-shimmer" />
              <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="w-[180px] shrink-0 space-y-2.5">
                    <div className="aspect-square rounded-[18px] ytm-shimmer" />
                    <div className="h-3.5 w-4/5 rounded ytm-shimmer" />
                    <div className="h-3 w-1/2 rounded ytm-shimmer" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : !loading && sections.length === 0 ? (
          <div className="liquid-glass rounded-[28px] p-10 text-center space-y-4">
            <Sparkles className="w-10 h-10 text-white/50 mx-auto" />
            <h2 className="text-xl font-semibold text-white">
              Unable to load Home feed
            </h2>
            <p className="text-sm text-white/60 max-w-md mx-auto">
              YouTube Music recommendations timed out. Retry loading or use the
              Search bar above.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="liquid-glass-pill px-5 py-2.5 rounded-full text-sm font-semibold text-white cursor-pointer"
            >
              Retry Feed
            </button>
          </div>
        ) : (
          <div
            key="home-main-feed"
            className="space-y-10 tab-fade-in"
          >
            {/* 2. "Speed Dial" (3×3 Interactive Grid with Pagination Dots) */}
            {currentSpeedDialItems.length > 0 && (
              <section className="space-y-3.5">
                <div className="flex items-end justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/50">
                      Listen again
                    </p>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-0.5">
                      Speed dial
                    </h1>
                  </div>

                  {speedDialPages.length > 1 && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={safeSpeedDialPage === 0}
                        onClick={() =>
                          changeSpeedDialPage(safeSpeedDialPage - 1)
                        }
                        aria-label="Previous Speed Dial page"
                        className="liquid-glass-pill p-2 rounded-full text-white/80 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={
                          safeSpeedDialPage >= speedDialPages.length - 1
                        }
                        onClick={() =>
                          changeSpeedDialPage(safeSpeedDialPage + 1)
                        }
                        aria-label="Next Speed Dial page"
                        className="liquid-glass-pill p-2 rounded-full text-white/80 hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="liquid-glass rounded-[30px] p-4 sm:p-5 flex flex-col lg:flex-row gap-6 items-stretch">
                  {/* Left: 3×3 Square Tile Grid + Pagination Dots */}
                  <div
                    className="w-full lg:w-[376px] xl:w-[465px] 2xl:w-[515px] shrink-0 flex flex-col justify-between gap-3.5"
                    onTouchStart={(e) => {
                      touchStartXRef.current =
                        e.changedTouches[0]?.clientX ?? null;
                    }}
                    onTouchEnd={(e) => {
                      const startX = touchStartXRef.current;
                      touchStartXRef.current = null;
                      if (startX === null) return;
                      const delta =
                        (e.changedTouches[0]?.clientX ?? startX) - startX;
                      if (delta < -42) {
                        changeSpeedDialPage(safeSpeedDialPage + 1);
                      } else if (delta > 42) {
                        changeSpeedDialPage(safeSpeedDialPage - 1);
                      }
                    }}
                  >
                    <LayoutGroup id="speed-dial-grid">
                    <AnimatePresence mode="wait" custom={pageDir}>
                      <m.div
                        key={`sd-page-${safeSpeedDialPage}`}
                        initial={{ opacity: 0, x: pageDir * 24 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: pageDir * -24 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="grid grid-cols-3 gap-2.5 sm:gap-3"
                      >
                        {currentSpeedDialItems.map((entry) => {
                          const isPinned = pinnedKeySet.has(entry.key);
                          const isArtist = entry.kind === "artist";
                          const isActiveTrack =
                            entry.kind === "song" &&
                            currentTrack?.videoId === entry.id;
                          const isBusy = busyPlayKey === entry.key;

                          return (
                            <m.div
                              layout
                              transition={APPLE_SPRING}
                              key={`sd-${entry.key}`}
                              role="button"
                              tabIndex={0}
                              onPointerEnter={() => {
                                if (entry.kind === "song" && entry.track) {
                                  warmStreamUrl(entry.track.videoId);
                                } else if (
                                  entry.kind === "album" ||
                                  entry.kind === "playlist" ||
                                  entry.kind === "synced-playlist" ||
                                  entry.kind === "artist"
                                ) {
                                  prefetchCollection(entry.kind, entry.id);
                                }
                              }}
                              onClick={() => void handlePlaySpeedDialEntry(entry)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setContextMenu({
                                  entry,
                                  x: e.clientX,
                                  y: e.clientY,
                                });
                              }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  void handlePlaySpeedDialEntry(entry);
                                }
                              }}
                              className={`group relative aspect-square rounded-[18px] overflow-hidden cursor-pointer border transition-all duration-200 hover:scale-[1.02] active:scale-[0.97] ${
                                isActiveTrack
                                  ? "border-sky-300/75 shadow-[0_0_24px_rgba(56,189,248,0.28)]"
                                  : "border-white/[0.14] hover:border-white/35 bg-white/[0.04]"
                              }`}
                            >
                              {isArtist ? (
                                /* Artist: Circular Glass Frame inside Square Tile */
                                <div className="w-full h-full flex flex-col items-center justify-center p-1.5 sm:p-2.5 bg-gradient-to-b from-white/[0.07] to-black/35">
                                  <div className="w-[54%] sm:w-[64%] aspect-square rounded-full p-1 bg-white/[0.08] border border-white/25 shadow-lg relative shrink-0">
                                    <ArtworkImage
                                      src={entry.thumbnail}
                                      alt={entry.title}
                                      className="w-full h-full"
                                      roundedClass="rounded-full"
                                    />
                                  </div>
                                  <div className="mt-1 sm:mt-1.5 w-full text-center px-1 min-w-0">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (entry.artist) onOpenArtist(entry.artist);
                                      }}
                                      className="max-w-full text-[11px] sm:text-xs font-semibold text-white hover:text-sky-300 transition-colors truncate cursor-pointer"
                                    >
                                      {entry.title}
                                    </button>
                                    <div className="hidden min-[380px]:block text-[10px] text-white/55 truncate">
                                      Artist
                                    </div>
                                  </div>
                                </div>
                              ) : (
                                /* Song / Album / Playlist: Rounded Square Cover Art */
                                <>
                                  <ArtworkImage
                                    src={entry.thumbnail}
                                    alt={entry.title}
                                    className="w-full h-full"
                                    roundedClass="rounded-[18px]"
                                  />
                                  <div
                                    aria-hidden="true"
                                    className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/90 via-black/45 to-transparent pointer-events-none"
                                  />
                                  <div className="absolute inset-x-2.5 bottom-2 flex items-center gap-1 min-w-0">
                                    <span className="text-[11px] sm:text-xs font-semibold text-white truncate drop-shadow">
                                      {entry.title}
                                    </span>
                                    <ExplicitBadge explicit={entry.explicit} />
                                  </div>
                                </>
                              )}

                              {/* Top-Left Pinned Indicator */}
                              {isPinned && (
                                <span
                                  title="Pinned to Speed Dial"
                                  className="absolute top-2 left-2 w-5 h-5 rounded-full bg-sky-400/25 border border-sky-300/60 flex items-center justify-center text-sky-200 pointer-events-none"
                                >
                                  <Pin className="w-2.5 h-2.5 fill-current" />
                                </span>
                              )}

                              {/* Top-Right Hover Pin Toggle */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTogglePin(entry);
                                }}
                                title={
                                  isPinned
                                    ? "Unpin from Speed Dial"
                                    : "Pin to Speed Dial"
                                }
                                aria-label={
                                  isPinned
                                    ? `Unpin ${entry.title} from Speed Dial`
                                    : `Pin ${entry.title} to Speed Dial`
                                }
                                className={`absolute top-2 right-2 w-7 h-7 rounded-full bg-black/65 border border-white/25 flex items-center justify-center text-white/90 hover:text-white transition-opacity cursor-pointer z-10 ${
                                  isPinned
                                    ? "opacity-90"
                                    : "hover-reveal"
                                }`}
                              >
                                {isPinned ? (
                                  <PinOff className="w-3.5 h-3.5 text-sky-300" />
                                ) : (
                                  <Pin className="w-3.5 h-3.5" />
                                )}
                              </button>

                              {/* Center Hover / Active Play Pill */}
                              <div
                                className={`pointer-events-none absolute inset-0 flex items-center justify-center transition-opacity ${
                                  isBusy || isActiveTrack
                                    ? "opacity-100"
                                    : "opacity-0 group-hover:opacity-100"
                                }`}
                              >
                                <span className="w-10 h-10 rounded-full bg-black/65 border border-white/30 flex items-center justify-center shadow-2xl">
                                  {isBusy ? (
                                    <Loader2 className="w-4 h-4 text-white animate-spin" />
                                  ) : isActiveTrack && isPlaying ? (
                                    <Pause className="w-4 h-4 text-white fill-white" />
                                  ) : (
                                    <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                                  )}
                                </span>
                              </div>
                            </m.div>
                          );
                        })}
                      </m.div>
                    </AnimatePresence>
                    </LayoutGroup>

                    {/* Glowing Pagination Dots Underneath */}
                    {speedDialPages.length > 1 && (
                      <div
                        className="flex items-center justify-center gap-2 pt-0.5"
                        role="tablist"
                        aria-label="Speed Dial pages"
                      >
                        {speedDialPages.map((_, pageIdx) => {
                          const active = pageIdx === safeSpeedDialPage;
                          return (
                            <button
                              key={`sd-dot-${pageIdx}`}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              aria-label={`Speed dial page ${pageIdx + 1}`}
                              onClick={() => changeSpeedDialPage(pageIdx)}
                              className={`h-2 rounded-full transition-all duration-250 cursor-pointer ${
                                active
                                  ? "w-7 bg-white shadow-[0_0_14px_rgba(255,255,255,0.78)]"
                                  : "w-2 bg-white/30 hover:bg-white/55"
                              }`}
                            />
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right (Desktop): Liquid Glass Featured Speed Dial Spotlight */}
                  {speedDialSpotlight && (
                    <div className="hidden lg:flex flex-1 min-w-0 relative rounded-[24px] p-4 xl:p-6 border border-white/15 bg-white/[0.03] overflow-hidden flex-col justify-between">
                      <div
                        aria-hidden="true"
                        className="absolute -right-20 -top-20 w-80 h-80 rounded-full opacity-35 pointer-events-none"
                        style={{
                          background: `radial-gradient(circle, ${palette.vibrant} 0%, transparent 70%)`,
                        }}
                      />

                      <div className="relative z-10 flex items-center justify-between gap-3">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/20 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/85">
                          <Sparkles className="w-3 h-3" />
                          <span>
                            {currentTrack ? "Now Spinning" : "Quick Jump"}
                          </span>
                        </span>
                        <span className="text-xs text-white/50">
                          Right-click or hover Pin on any tile
                        </span>
                      </div>

                      <div className="relative z-10 flex flex-col xl:flex-row items-start xl:items-center gap-3 xl:gap-5 my-2.5 xl:my-4">
                        <ArtworkImage
                          src={speedDialSpotlight.thumbnail}
                          alt={speedDialSpotlight.title}
                          className="w-24 h-24 xl:w-40 xl:h-40 shrink-0 shadow-[0_24px_48px_-12px_rgba(0,0,0,0.85)] border border-white/25"
                          roundedClass={
                            speedDialSpotlight.kind === "artist"
                              ? "rounded-full"
                              : "rounded-[24px]"
                          }
                        />
                        <div className="min-w-0 w-full space-y-2">
                          <div className="flex items-center gap-2">
                            <h2 className="text-2xl xl:text-3xl font-bold tracking-tight text-white line-clamp-2">
                              {speedDialSpotlight.title}
                            </h2>
                            <ExplicitBadge
                              explicit={speedDialSpotlight.explicit}
                            />
                          </div>
                          <div className="text-sm text-white/70 truncate">
                            {speedDialSpotlight.track ? (
                              <ArtistLinks track={speedDialSpotlight.track} />
                            ) : speedDialSpotlight.album ? (
                              <ArtistLinks
                                artistName={speedDialSpotlight.album.artist}
                                thumbnail={speedDialSpotlight.thumbnail}
                              />
                            ) : speedDialSpotlight.artist ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenArtist(speedDialSpotlight.artist!)
                                }
                                className="hover:text-white transition-colors cursor-pointer"
                              >
                                {speedDialSpotlight.subtitle}
                              </button>
                            ) : (
                              speedDialSpotlight.subtitle
                            )}
                          </div>
                          <p className="text-xs text-white/45 pt-1">
                            {speedDialPages.reduce(
                              (sum, p) => sum + p.length,
                              0
                            )}{" "}
                            favorites &amp; recent spins across{" "}
                            {speedDialPages.length}{" "}
                            {speedDialPages.length === 1 ? "page" : "pages"}
                          </p>
                        </div>
                      </div>

                      <div className="relative z-10 flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePlaySpeedDialEntry(speedDialSpotlight)
                          }
                          disabled={busyPlayKey === speedDialSpotlight.key}
                          className="bg-white text-black px-5 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 shadow-[0_8px_24px_rgba(255,255,255,0.3)] hover:scale-[1.03] active:scale-[0.96] transition-transform cursor-pointer disabled:opacity-75"
                        >
                          {busyPlayKey === speedDialSpotlight.key ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : currentTrack?.videoId === speedDialSpotlight.id &&
                            isPlaying ? (
                            <Pause className="w-4 h-4 fill-black" />
                          ) : (
                            <Play className="w-4 h-4 fill-black" />
                          )}
                          <span>
                            {busyPlayKey === speedDialSpotlight.key
                              ? "Loading…"
                              : currentTrack?.videoId === speedDialSpotlight.id &&
                                  isPlaying
                                ? "Pause"
                                : "Play Now"}
                          </span>
                        </button>

                        {speedDialSpotlight.track && (
                          <button
                            type="button"
                            onClick={() =>
                              onStartRadio(speedDialSpotlight.track!)
                            }
                            className="liquid-glass-pill px-4 py-2.5 rounded-full text-sm font-medium text-white inline-flex items-center gap-2 hover:scale-[1.03] active:scale-[0.96] transition-transform cursor-pointer"
                          >
                            <Radio className="w-4 h-4" />
                            <span>Start Radio</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* 2B. "Listen again" (Live Reactive History Shelf with Framer Motion Layout) */}
            {listenAgainCarouselItems.length > 0 && (
              <MediaCarousel
                title="Listen again"
                subtitle="Updates live from your active playback & YouTube Music"
                items={listenAgainCarouselItems}
                busyId={busyPlayKey}
                enableLayout
                onPlayItem={(item, idx) =>
                  void handlePlayCarouselItem(
                    item,
                    listenAgainCarouselItems,
                    idx
                  )
                }
                onSelectItem={(item) =>
                  handleSelectCarouselItem(item, listenAgainCarouselItems)
                }
                onPrefetchItem={handlePrefetchCarouselItem}
              />
            )}

            {/* 3. "Quick Picks" (4-Row × Multi-Column Track Grid + "Play All") */}
            <QuickPicksGrid
              title="Quick picks"
              subtitle={
                seededQuickPicks?.seedTitle
                  ? `Inspired by "${seededQuickPicks.seedTitle}" · ${seededQuickPicks.seedArtist}`
                  : "Start radio based on a song"
              }
              tracks={quickPickTracks}
              currentTrackId={currentTrack?.videoId ?? null}
              isPlaying={isPlaying}
              isLiked={isLiked}
              onToggleLike={toggleLike}
              onPlayTrackWithRadio={(track, idx) =>
                handlePlayQuickPickWithRadio(track, idx, quickPickTracks)
              }
              onPlayAll={() => playQueue(quickPickTracks, 0)}
            />

            {/* 3B. Live Personalized YouTube Music Home Shelves (placed up top when signed in) */}
            {(ytmConnected || isAuthenticated) &&
              extraSections.map(renderExtraSection)}

            {/* 4. "Mixed for You" (4 Smart Personalized Daily Mixes) */}
            <section className="carousel-section space-y-3.5">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Mixed for you
                </h2>
                <p className="text-xs sm:text-sm text-white/55 mt-0.5">
                  Daily 25-track playlists built dynamically around your taste
                </p>
              </div>

              <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory">
                {DAILY_MIX_DEFINITIONS.map((mix) => {
                  const seedThumbs = getMixSeedThumbnails(mix.id, {
                    mergedRecentlyPlayed: effectiveRecentTracks,
                    likedSongs,
                    quickPickTracks,
                  });
                  const isBusy = busyMixId === mix.id;
                  const isLiveSupermix =
                    mix.id === "supermix" && Boolean(latestSeedTrack);
                  const mixSubtitle = isLiveSupermix
                    ? `Live seeded from ${latestSeedTrack!.artist} & recent plays`
                    : mix.subtitle;

                  return (
                    <GlassCard
                      key={mix.id}
                      onClick={() => void handlePlayDailyMix(mix)}
                      className="group w-[198px] sm:w-[224px] shrink-0 snap-start p-3 cursor-pointer"
                    >
                      <div
                        className={`relative aspect-square w-full rounded-[16px] mb-3 overflow-hidden bg-gradient-to-br ${mix.gradientClass} border border-white/25`}
                        style={{
                          boxShadow: `0 18px 34px -10px ${mix.glowRgba}`,
                        }}
                      >
                        {/* Seeded Artwork Mosaic Behind Frosted Mesh */}
                        {seedThumbs.length > 0 && (
                          <div className="grid grid-cols-2 grid-rows-2 w-full h-full opacity-50 mix-blend-luminosity scale-105 group-hover:scale-110 transition-transform duration-300">
                            {Array.from({ length: 4 }).map((_, idx) => {
                              const thumb =
                                seedThumbs[idx % seedThumbs.length];
                              return thumb ? (
                                <ArtworkImage
                                  key={`${mix.id}-art-${idx}`}
                                  src={thumb}
                                  alt=""
                                  className="w-full h-full"
                                  roundedClass="rounded-none"
                                />
                              ) : null;
                            })}
                          </div>
                        )}

                        <div
                          aria-hidden="true"
                          className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-white/10"
                        />

                        <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/45 border border-white/30 text-[10px] font-bold tracking-[0.12em] text-white">
                          {mix.badge}
                        </div>

                        <div className="absolute inset-x-3 bottom-3 flex items-end justify-between gap-2">
                          <div>
                            <div className="text-lg font-extrabold tracking-tight text-white leading-tight drop-shadow">
                              {mix.title}
                            </div>
                            <div className="text-[11px] text-white/80 font-medium">
                              {isLiveSupermix
                                ? "25 tracks · Live Seeded"
                                : "25 tracks · Radio Mix"}
                            </div>
                          </div>

                          <span className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-xl shrink-0 group-hover:scale-105 transition-transform">
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 fill-black ml-0.5" />
                            )}
                          </span>
                        </div>
                      </div>

                      <div className="text-[14px] font-semibold text-white truncate">
                        {mix.title}
                      </div>
                      <div className="text-[12px] text-white/55 truncate mt-0.5">
                        {mixSubtitle}
                      </div>
                    </GlassCard>
                  );
                })}
              </div>
            </section>

            {/* 5A. "From Your Library" */}
            <section className="carousel-section space-y-3.5">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Library className="w-4 h-4 text-white/65" />
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                      From your library
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-white/55 mt-0.5">
                    {isAuthenticated
                      ? "Your synced Google / YouTube Music playlists & likes"
                      : "Your liked songs, local mixes & connected playlists"}
                  </p>
                </div>

                <div className="hidden sm:flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      libraryScrollerRef.current?.scrollBy({
                        left: -460,
                        behavior: "smooth",
                      })
                    }
                    aria-label="Scroll From your library left"
                    className="liquid-glass-pill p-2 rounded-full text-white/75 hover:text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      libraryScrollerRef.current?.scrollBy({
                        left: 460,
                        behavior: "smooth",
                      })
                    }
                    aria-label="Scroll From your library right"
                    className="liquid-glass-pill p-2 rounded-full text-white/75 hover:text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div
                ref={libraryScrollerRef}
                className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
              >
                {/* Liked Songs Card */}
                <GlassCard
                  onClick={() => onOpenLibraryPlaylist("liked")}
                  className="group w-[168px] sm:w-[196px] shrink-0 snap-start p-3 cursor-pointer"
                >
                  <div className="relative aspect-square rounded-[16px] bg-gradient-to-br from-rose-500 via-pink-500 to-fuchsia-600 flex items-center justify-center mb-3 shadow-xl">
                    <Heart className="w-12 h-12 text-white fill-white" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleQuickPlayLibraryPlaylist({ kind: "liked" });
                      }}
                      aria-label="Quick play Liked Songs"
                      className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 transition-all shadow-xl hover:scale-105 cursor-pointer"
                    >
                      <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                    </button>
                  </div>
                  <div className="text-[14px] font-semibold text-white truncate">
                    Liked Songs
                  </div>
                  <div className="text-[12px] text-white/55 truncate mt-0.5">
                    {likedSongs.length}{" "}
                    {likedSongs.length === 1 ? "song" : "songs"}
                  </div>
                </GlassCard>

                {/* Local Custom Playlists */}
                {playlists.map((pl) => (
                  <GlassCard
                    key={`lib-local-${pl.id}`}
                    onClick={() => onOpenLibraryPlaylist(pl.id)}
                    className="group w-[168px] sm:w-[196px] shrink-0 snap-start p-3 cursor-pointer"
                  >
                    <div className="relative aspect-square w-full mb-3">
                      {pl.tracks[0]?.thumbnail ? (
                        <ArtworkImage
                          src={pl.tracks[0].thumbnail}
                          alt={pl.name}
                          className="w-full h-full shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)]"
                          roundedClass="rounded-[16px]"
                        />
                      ) : (
                        <div className="w-full h-full rounded-[16px] bg-gradient-to-br from-indigo-500/45 via-slate-700/40 to-cyan-500/40 border border-white/15 flex items-center justify-center">
                          <Disc className="w-10 h-10 text-white/65" />
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickPlayLibraryPlaylist({
                            kind: "local",
                            id: pl.id,
                            title: pl.name,
                            tracks: pl.tracks,
                          });
                        }}
                        aria-label={`Quick play ${pl.name}`}
                        className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 transition-all shadow-xl hover:scale-105 cursor-pointer"
                      >
                        <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                      </button>
                    </div>
                    <div className="text-[14px] font-semibold text-white truncate">
                      {pl.name}
                    </div>
                    <div className="text-[12px] text-white/55 truncate mt-0.5">
                      {pl.tracks.length}{" "}
                      {pl.tracks.length === 1 ? "song" : "songs"}
                    </div>
                  </GlassCard>
                ))}

                {/* Synced YouTube Music Playlists & Mixes */}
                {[...syncedPlaylists, ...personalMixes]
                  .slice(0, 14)
                  .map((pl) => {
                    const isBusy = busyPlayKey === `lib-sync:${pl.playlistId}`;
                    return (
                      <GlassCard
                        key={`lib-sync-${pl.playlistId}`}
                        onPointerEnter={() =>
                          prefetchCollection("synced-playlist", pl.playlistId)
                        }
                        onClick={() => onOpenSyncedPlaylist(pl)}
                        className="group w-[168px] sm:w-[196px] shrink-0 snap-start p-3 cursor-pointer"
                      >
                        <div className="relative aspect-square w-full mb-3">
                          <ArtworkImage
                            src={pl.thumbnail}
                            alt={pl.title}
                            className="w-full h-full shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)]"
                            roundedClass="rounded-[16px]"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickPlayLibraryPlaylist({
                                kind: "synced",
                                playlist: pl,
                              });
                            }}
                            aria-label={`Quick play ${pl.title}`}
                            className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 transition-all shadow-xl hover:scale-105 cursor-pointer"
                          >
                            {isBusy ? (
                              <Loader2 className="w-4 h-4 text-white animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                            )}
                          </button>
                        </div>
                        <div className="text-[14px] font-semibold text-white truncate">
                          {pl.title}
                        </div>
                        <div className="text-[12px] text-white/55 truncate mt-0.5">
                          {typeof pl.trackCount === "number"
                            ? `${pl.trackCount} songs`
                            : pl.author || "YouTube Music"}
                        </div>
                      </GlassCard>
                    );
                  })}
              </div>
            </section>

            {/* 5B. "Forgotten Favorites" */}
            {forgottenFavorites.length > 0 && (
              <MediaCarousel
                title="Forgotten favorites"
                subtitle="Shuffled older likes & earlier spins ready to rediscover"
                headerAction={
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setForgottenSeed((s) => s + 1)}
                      className="liquid-glass-pill px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reshuffle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => playQueue(forgottenFavorites, 0)}
                      className="liquid-glass-pill px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Play</span>
                    </button>
                  </div>
                }
                items={forgottenFavorites.map((track) => ({
                  kind: "song" as const,
                  id: track.videoId,
                  title: track.title,
                  subtitle: track.artist,
                  thumbnail: track.thumbnail,
                  track,
                }))}
                busyId={busyPlayKey}
                onPlayItem={(item, idx) =>
                  void handlePlayCarouselItem(
                    item,
                    forgottenFavorites.map((track) => ({
                      kind: "song" as const,
                      id: track.videoId,
                      title: track.title,
                      subtitle: track.artist,
                      thumbnail: track.thumbnail,
                      track,
                    })),
                    idx
                  )
                }
                onSelectItem={(item) =>
                  handleSelectCarouselItem(
                    item,
                    forgottenFavorites.map((track) => ({
                      kind: "song" as const,
                      id: track.videoId,
                      title: track.title,
                      subtitle: track.artist,
                      thumbnail: track.thumbnail,
                      track,
                    }))
                  )
                }
                onPrefetchItem={handlePrefetchCarouselItem}
              />
            )}

            {/* 6. "New Releases" & "Trending Charts" + Personalized Home Carousels */}
            {newReleasesSection && (
              <MediaCarousel
                title={newReleasesSection.title}
                subtitle={newReleasesSection.subtitle}
                items={newReleasesSection.items}
                busyId={busyPlayKey}
                onPlayItem={(item, idx) =>
                  void handlePlayCarouselItem(
                    item,
                    newReleasesSection.items,
                    idx
                  )
                }
                onSelectItem={(item) =>
                  handleSelectCarouselItem(item, newReleasesSection.items)
                }
                onPrefetchItem={handlePrefetchCarouselItem}
              />
            )}

            {trendingChartsSection && (
              <MediaCarousel
                title={trendingChartsSection.title}
                subtitle={trendingChartsSection.subtitle}
                items={trendingChartsSection.items}
                busyId={busyPlayKey}
                onPlayItem={(item, idx) =>
                  void handlePlayCarouselItem(
                    item,
                    trendingChartsSection.items,
                    idx
                  )
                }
                onSelectItem={(item) =>
                  handleSelectCarouselItem(item, trendingChartsSection.items)
                }
                onPrefetchItem={handlePrefetchCarouselItem}
              />
            )}

            {!ytmConnected &&
              !isAuthenticated &&
              extraSections.map(renderExtraSection)}
          </div>
        )}

      {/* Right-Click Floating Glass Context Menu for Speed Dial Pinning */}
      {contextMenu &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="menu"
            onClick={(e) => e.stopPropagation()}
            style={{
              top: Math.max(
                12,
                Math.min(
                  contextMenu.y,
                  window.innerHeight - 210
                )
              ),
              left: Math.max(
                12,
                Math.min(
                  contextMenu.x,
                  window.innerWidth - 220
                )
              ),
            }}
            className="fixed z-[60] w-52 rounded-2xl p-1.5 liquid-glass-menu shadow-2xl space-y-0.5"
          >
          <button
            type="button"
            onClick={() => {
              handleTogglePin(contextMenu.entry);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/12 transition-colors cursor-pointer text-left"
          >
            {pinnedKeySet.has(contextMenu.entry.key) ? (
              <>
                <PinOff className="w-3.5 h-3.5 text-sky-300" />
                <span>Unpin from Speed Dial</span>
              </>
            ) : (
              <>
                <Pin className="w-3.5 h-3.5 text-sky-300" />
                <span>Pin to Speed Dial</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              const target = contextMenu.entry;
              setContextMenu(null);
              void handlePlaySpeedDialEntry(target);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/12 transition-colors cursor-pointer text-left"
          >
            <Play className="w-3.5 h-3.5 fill-white" />
            <span>Play immediately</span>
          </button>

          {contextMenu.entry.track && (
            <button
              type="button"
              onClick={() => {
                const track = contextMenu.entry.track!;
                setContextMenu(null);
                onStartRadio(track);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/12 transition-colors cursor-pointer text-left"
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Start radio</span>
            </button>
          )}

          {(contextMenu.entry.album ||
            contextMenu.entry.artist ||
            contextMenu.entry.playlist) && (
            <button
              type="button"
              onClick={() => {
                const target = contextMenu.entry;
                setContextMenu(null);
                if (target.album) onOpenAlbum(target.album);
                else if (target.artist) onOpenArtist(target.artist);
                else if (target.playlist) {
                  if (target.kind === "synced-playlist") {
                    onOpenSyncedPlaylist(target.playlist);
                  } else {
                    onOpenPlaylist(target.playlist);
                  }
                }
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-white hover:bg-white/12 transition-colors cursor-pointer text-left"
            >
              <Disc className="w-3.5 h-3.5" />
              <span>Open details</span>
            </button>
          )}
        </div>,
          document.body
        )}
    </div>
    </LazyMotion>
  );
}
