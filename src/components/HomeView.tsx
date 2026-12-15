"use client";

import { collection, isNativeTrack } from "@/lib/collection";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { LayoutGroup, LazyMotion, domMax, m } from "framer-motion";
import {
  AudioLines,
  Ellipsis,
  CloudRain,
  Dumbbell,
  Headphones,
  Sun,
  TrainFront,
  Waves,
  Zap,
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
import { upgradeArtworkUrl } from "@/lib/format";
import { useAudio } from "@/context/AudioContext";
import { useMusicSync } from "./MusicSync";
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

const moodArt = {
  All: { icon: AudioLines, color: "#f12654" },
  Energize: { icon: Zap, color: "#ff681f" },
  Relax: { icon: Waves, color: "#00ae89" },
  Workout: { icon: Dumbbell, color: "#2776f5" },
  Focus: { icon: Headphones, color: "#9246ee" },
  Commute: { icon: TrainFront, color: "#039bbc" },
  "Feel Good": { icon: Sun, color: "#f59a04" },
  Sad: { icon: CloudRain, color: "#5967cc" },
} as const;

const MOOD_SEARCH_CACHE = new Map<string, SearchSuggestionsResponse>();

/** Renders YouTube Music's crisp frosted explicit [E] badge when applicable. */
function ExplicitBadge({ explicit }: { explicit?: boolean }) {
  if (!explicit) return null;
  return (
    <span
      title="Explicit"
      aria-label="Explicit"
      className="inline-flex items-center justify-center shrink-0 w-[15px] h-[15px] rounded-[3px] bg-white/18 border border-white/25 text-[9px] font-bold text-ink leading-none"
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
    el.scrollBy({ left: dir * ((el.firstElementChild?.clientWidth ?? 360) + 16), behavior: "smooth" });
  };

  if (tracks.length === 0) return null;

  return (
    <section className="carousel-section space-y-3.5">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            {subtitle}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink mt-0.5">
            {title}
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onPlayAll}
            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Play All</span>
          </button>

          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => scrollColumns(-1)}
              aria-label={`Scroll ${title} left`}
              className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollColumns(1)}
              aria-label={`Scroll ${title} right`}
              className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="quick-picks grid grid-rows-4 grid-flow-col gap-x-4 gap-y-2 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2"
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
                      active ? "text-sky-800" : "text-ink"
                    }`}
                  >
                    {track.title}
                  </span>
                  <ExplicitBadge explicit={track.explicit} />
                </div>
                <div className="text-[12px] text-muted truncate mt-0.5">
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
                    ? "text-rose-800 opacity-100"
                    : "text-muted opacity-70 sm:opacity-0 sm:group-hover:opacity-100 hover:text-ink"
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
type FeaturedItem = HomeSectionItem & { feature?: string };

function homeHighlights(sections: HomeSection[], recent: HomeSectionItem[]) {
  const picks: FeaturedItem[] = [];
  const add = (item: HomeSectionItem | undefined, feature: string) => {
    if (item?.thumbnail && !picks.some(pick => pick.id === item.id)) {
      picks.push({ ...item, feature });
    }
  };
  add(recent.find(item => !isNativeTrack(item.id)), "Recently Played");
  for (const section of sections) {
    // Skip the lead tile when possible so the two shelves show different artwork.
    const choices = section.items.filter(item => item.thumbnail && !picks.some(p => p.id === item.id));
    const item = choices[1] ?? choices[0];
    add(item, section.title);
    if (picks.length === 9) break;
  }
  const track = collection[0];
  picks.splice(1, 0, {
    id: track.videoId, title: track.title, subtitle: track.artist,
    thumbnail: track.thumbnail, kind: "song", track, feature: "Lumina Originals",
  });
  return picks;
}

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
  items: FeaturedItem[];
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
    el.scrollBy({ left: dir * el.clientWidth, behavior: "auto" });
  };

  if (items.length === 0) return null;

  const renderCard = (item: FeaturedItem, idx: number) => {
    const isExplicit = Boolean(item.track?.explicit || item.album?.explicit);
    const isArtist = item.kind === "artist";
    const isBusy = busyId === `${item.kind}:${item.id}`;

    if (item.feature) {
      const art = upgradeArtworkUrl(item.thumbnail, 512);
      return (
        <article key={item.kind + item.id} className="feature-card" onPointerEnter={() => onPrefetchItem?.(item)}>
          <button className="feature-details" type="button" onClick={() => onSelectItem(item, idx)}>
            <ArtworkImage src={art} alt="" roundedClass="" className="feature-cover" eager={idx < 4} />
            <span className="feature-caption">
              <ArtworkImage src={art} alt="" roundedClass="" className="feature-tint" />
              <span className="feature-label">{item.feature}</span>
              <strong>{item.title}</strong>
              <span>{item.subtitle || item.kind}</span>
            </span>
          </button>
          <button type="button" className="feature-play" aria-label={"Play " + item.title}
            disabled={isBusy} onClick={() => onPlayItem(item, idx)}>
            {isBusy ? <Loader2 size={17} className="animate-spin" /> : <Play size={16} fill="currentColor" />}
          </button>
        </article>
      );
    }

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
            roundedClass={isArtist ? "rounded-full" : "rounded-[9px]"}
          />

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPlayItem(item, idx);
            }}
            aria-label={`Play ${item.title}`}
            className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 transition-all shadow-xl hover:scale-105 cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="w-4 h-4 text-ink animate-spin" />
            ) : (
              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[14px] font-semibold text-ink truncate leading-snug">
            {item.title}
          </span>
          <ExplicitBadge explicit={isExplicit} />
        </div>
        <div className="text-[12px] text-muted truncate mt-0.5 flex items-center gap-1 min-w-0">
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
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-muted mt-0.5 truncate">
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
              className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => scrollBy(1)}
              aria-label={`Scroll ${title} right`}
              className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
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
    playTrack,
    playQueue,
    togglePlayPause,
    playRadio,
  } = useAudio();
  const {
    likedSongs,
    syncedLikedSongs,
    playlists,
    mergedRecentlyPlayed,
    playlistSeeds,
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

  const { history: musicHistory, picks: musicPicks } = useMusicSync();
  const speedDialScope = userEmail ? userEmail.toLowerCase() : "guest";
  const { entries: liveHistory, liveTracks } = useLiveHistory(speedDialScope);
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

  const latestSeedTrack = [...effectiveRecentTracks, ...musicHistory, ...likedSongs, ...playlistSeeds]
    .find(track => !isNativeTrack(track.videoId)) ?? null;
  const hasPersonalFeed = Boolean(musicHistory.length || musicPicks.length || effectiveRecentTracks.length || subscribedArtists.length ||
    likedSongs.length || syncedPlaylists.length);

  // Mood filter state
  const [activeMood, setActiveMood] = useState<MoodChip>("All");
  const [moodResponse, setMoodResponse] = useState<{
    mood: string;
    data: SearchSuggestionsResponse | null;
    error: boolean;
  } | null>(null);

  const dialRef = useRef<HTMLDivElement>(null);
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

  useEffect(() => {
    const seed = latestSeedTrack;
    if (!seed) return;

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

  const dialRequest = useRef(0);
  useEffect(() => () => { dialRequest.current += 1; }, [currentTrack?.videoId]);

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

  const listenAgainEntries = useMemo(
    () =>
      buildListenAgainEntries({
        liveHistory,
        mergedRecentlyPlayed: effectiveRecentTracks,
      }),
    [liveHistory, effectiveRecentTracks]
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

  const highlights = useMemo(
    () => homeHighlights(sections, listenAgainCarouselItems),
    [sections, listenAgainCarouselItems]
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

  const radioSeed = seededQuickPicks?.seedVideoId === latestSeedTrack?.videoId ? seededQuickPicks : null;
  const generatedPicks = useMemo(
    () =>
      buildQuickPickTracks({
        sections,
        mergedRecentlyPlayed: effectiveRecentTracks,
        likedSongs,
        playlistSeeds: [...musicHistory, ...playlistSeeds],
        seededRadioTracks: radioSeed?.tracks,
      }),
    [sections, effectiveRecentTracks, likedSongs, playlistSeeds, musicHistory, radioSeed]
  );
  const quickPickTracks = musicPicks.length ? musicPicks : generatedPicks;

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
      playRadio(track, remaining);
    },
    [currentTrack?.videoId, playRadio, togglePlayPause]
  );

  // Overlap the first collection lookup with rendering on playlist-heavy feeds.
  const firstPick = speedDialPages[0]?.[0];
  useEffect(() => {
    if (!firstPick || firstPick.kind === "song" || currentTrack) return;
    const { kind, id } = firstPick;
    const timer = window.setTimeout(() => prefetchCollection(kind, id), 150);
    return () => window.clearTimeout(timer);
  }, [firstPick, currentTrack]);

  // Speed Dial direct playback without leaving Home
  const handlePlaySpeedDialEntry = useCallback(
    async (entry: SpeedDialEntry) => {
      const request = ++dialRequest.current;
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
        if (request !== dialRequest.current) return;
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
          if (request !== dialRequest.current) return;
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

  const scrollDial = (direction: number) => {
    const shelf = dialRef.current;
    if (!shelf) return;
    shelf.scrollBy({ left: direction * shelf.clientWidth, behavior: "auto" });
  };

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
        } else if (item.kind === "artist" && item.artist) {
          onOpenArtist(item.artist);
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
    [onOpenAlbum, onOpenArtist, onOpenPlaylist, onOpenSyncedPlaylist, onShowToast, playQueue, syncedPlaylistIdSet]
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
    <div className="space-y-5">
      <section className="music-intro" aria-labelledby="music-title">
        <h1 id="music-title">Home</h1>
        <div className="mood-grid no-scrollbar" role="group" aria-label="Mood and activity filters">
          {MOOD_CHIPS.map((mood) => {
            const { icon: Icon, color } = moodArt[mood];
            const active = activeMood === mood;
            return (
              <button
                key={mood}
                type="button"
                className="mood-card"
                aria-pressed={active}
                onClick={() => void handleSelectMood(mood)}
              >
                <span className="mood-art" aria-hidden="true" style={{ "--tint": color } as React.CSSProperties}>
                  <Icon />
                </span>
                <span>{mood === "All" ? "All music" : mood}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Smooth Switching Between Mood View and Main Home Feed */}
      {activeMood !== "All" ? (
        <div
          key={`mood-feed-${activeMood}`}
          className="space-y-9 tab-fade-in"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {activeMood} Music
              </h2>
            </div>
            <button
              type="button"
              onClick={() => void handleSelectMood("All")}
              className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-ink cursor-pointer"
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
                <Sparkles className="w-8 h-8 text-muted mx-auto" />
                <p className="text-sm text-secondary">
                  Unable to load {activeMood} playlists right now.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    MOOD_SEARCH_CACHE.delete(activeMood);
                    void handleSelectMood(activeMood, true);
                  }}
                  className="liquid-glass-pill px-5 py-2 rounded-full text-xs font-semibold text-ink cursor-pointer"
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
        ) : loading && sections.length === 0 && !hasPersonalFeed ? (
          /* Skeleton Shimmer Loading View */
          <div
            key="home-skeleton"
            className="space-y-9 tab-fade-in"
          >
            <div className="space-y-3.5" aria-label="Loading top picks">
              <div className="w-36 h-7 rounded-lg ytm-shimmer" />
              <div className="flex gap-4 overflow-hidden">
                {Array.from({ length: 5 }, (_, idx) => (
                  <div key={idx} className="feature-card aspect-[3/4] ytm-shimmer" />
                ))}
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
        ) : !loading && sections.length === 0 && !hasPersonalFeed ? (
          <div className="liquid-glass rounded-[28px] p-10 text-center space-y-4">
            <Sparkles className="w-10 h-10 text-muted mx-auto" />
            <h2 className="text-xl font-semibold text-ink">
              Unable to load Home feed
            </h2>
            <p className="text-sm text-muted max-w-md mx-auto">
              YouTube Music recommendations timed out. Retry loading or use the
              Search bar above.
            </p>
            <button
              type="button"
              onClick={onRetry}
              className="liquid-glass-pill px-5 py-2.5 rounded-full text-sm font-semibold text-ink cursor-pointer"
            >
              Retry Feed
            </button>
          </div>
        ) : (
          <div
            key="home-main-feed"
            className="space-y-7 tab-fade-in"
          >
            {highlights.length > 1 && (
              <MediaCarousel
                title="Top Picks"
                items={highlights}
                busyId={busyPlayKey}
                onPrefetchItem={handlePrefetchCarouselItem}
                onSelectItem={item => item.id === collection[0].videoId
                  ? onOpenLibraryPlaylist("offline")
                  : handleSelectCarouselItem(item, highlights)}
                onPlayItem={(item, index) => {
                  if (item.id === collection[0].videoId) playQueue(collection);
                  else void handlePlayCarouselItem(item, highlights, index);
                }}
              />
            )}
            {speedDialPages.length > 0 && (
              <section aria-label="Speed dial" className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight">Speed Dial</h2>
                  <div className="flex gap-2">
                    <button type="button" aria-label="Previous Speed Dial page" className="liquid-glass-pill rounded-full p-2" onClick={() => scrollDial(-1)}>
                      <ChevronLeft size={16} />
                    </button>
                    <button type="button" aria-label="Next Speed Dial page" className="liquid-glass-pill rounded-full p-2" onClick={() => scrollDial(1)}>
                      <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
                <div className="dial-shelf no-scrollbar" ref={dialRef}>
                  {speedDialPages.flat().map((entry, index) => {
                    const active = entry.kind === "song" && currentTrack?.videoId === entry.id;
                    const pinned = pinnedKeySet.has(entry.key);
                    return (
                      <article key={entry.key} className="group min-w-0 snap-start">
                        <button
                          type="button"
                          aria-label={(active && isPlaying ? "Pause " : "Play ") + entry.title}
                          className="dial-cover"
                          onPointerEnter={() => {
                            if (entry.kind === "song") warmStreamUrl(entry.id);
                            else prefetchCollection(entry.kind, entry.id);
                          }}
                          onClick={() => void handlePlaySpeedDialEntry(entry)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({ entry, x: e.clientX, y: e.clientY });
                          }}
                        >
                          <ArtworkImage
                            src={upgradeArtworkUrl(entry.track?.thumbnailHigh || entry.thumbnail, 480)}
                            eager={index < 3}
                            alt={entry.title}
                            roundedClass={entry.kind === "artist" ? "rounded-full" : "rounded-[9px]"}
                          />
                          {pinned && <Pin className="absolute top-2 right-2 rounded-full bg-black/60 p-1.5 text-white" size={26} />}
                          <span className={active || busyPlayKey === entry.key ? "dial-play" : "dial-play hover-reveal"}>
                            {busyPlayKey === entry.key ? <Loader2 className="animate-spin" size={18} /> :
                              active && isPlaying ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                          </span>
                        </button>
                        <div className="flex items-center gap-1 mt-2">
                          <button type="button" className="text-sm font-semibold truncate hover:underline" onClick={() => void handlePlaySpeedDialEntry(entry)}>
                            {entry.title}
                          </button>
                          <ExplicitBadge explicit={entry.explicit} />
                          <button
                            className="ml-auto shrink-0 text-muted hover:text-ink p-1"
                            type="button"
                            aria-label={"Options for " + entry.title}
                            onClick={(event) => {
                              event.stopPropagation();
                              const rect = event.currentTarget.getBoundingClientRect();
                              setContextMenu({ entry, x: rect.left, y: rect.bottom });
                            }}
                          >
                            <Ellipsis size={17} />
                          </button>
                        </div>
                        <div className="text-[13px] text-muted truncate">
                          {entry.track ? <ArtistLinks track={entry.track} /> :
                            entry.artist ? <button type="button" onClick={() => onOpenArtist(entry.artist!)}>Artist</button> :
                            entry.album ? <ArtistLinks artistName={entry.album.artist} thumbnail={entry.thumbnail} /> :
                            entry.subtitle || "Playlist"}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {musicHistory.length > 0 && renderExtraSection({
              id: "music-history",
              title: "YouTube Music history",
              items: musicHistory.map(track => ({
                kind: "song", id: track.videoId, title: track.title,
                subtitle: track.artist, thumbnail: track.thumbnail, track,
              })),
            })}

            {/* 2B. "Listen again" (Live Reactive History Shelf with Framer Motion Layout) */}
            {listenAgainCarouselItems.length > 0 && (
              <MediaCarousel
                title="Recently Played"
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
                musicPicks.length ? "From YouTube Music" : radioSeed?.seedTitle
                  ? `Inspired by "${radioSeed.seedTitle}" · ${radioSeed.seedArtist}`
                  : hasPersonalFeed ? "Based on your plays and library" : "Start radio based on a song"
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

            {subscribedArtists.length > 0 && renderExtraSection({
              id: "youtube-subscriptions",
              title: "Your subscriptions",
              items: subscribedArtists.map(artist => ({
                kind: "artist", id: artist.browseId, title: artist.name,
                subtitle: "Subscribed", thumbnail: artist.thumbnail, artist,
              })),
            })}
            {syncedLikedSongs.length > 0 && renderExtraSection({
              id: "youtube-likes",
              title: "Liked on YouTube",
              items: syncedLikedSongs.slice(0, 20).map(track => ({
                kind: "song", id: track.videoId, title: track.title,
                subtitle: track.artist, thumbnail: track.thumbnail, track,
              })),
            })}
            {(ytmConnected || isAuthenticated) &&
              extraSections.map(renderExtraSection)}

            {/* 4. "Mixed for You" (4 Smart Personalized Daily Mixes) */}
            <section className="carousel-section space-y-3.5">
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                  Mixed for you
                </h2>
                <p className="text-xs sm:text-sm text-muted mt-0.5">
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
                        className={`on-art relative aspect-square w-full rounded-[16px] mb-3 overflow-hidden bg-gradient-to-br ${mix.gradientClass} border border-white/25`}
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
                            <div className="text-lg font-extrabold tracking-tight text-ink leading-tight drop-shadow">
                              {mix.title}
                            </div>
                            <div className="text-[11px] text-ink font-medium">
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

                      <div className="text-[14px] font-semibold text-ink truncate">
                        {mix.title}
                      </div>
                      <div className="text-[12px] text-muted truncate mt-0.5">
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
                    <Library className="w-4 h-4 text-secondary" />
                    <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                      From your library
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-muted mt-0.5">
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
                    className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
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
                    className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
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
                  <div className="text-[14px] font-semibold text-ink truncate">
                    Liked Songs
                  </div>
                  <div className="text-[12px] text-muted truncate mt-0.5">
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
                          <Disc className="w-10 h-10 text-secondary" />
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
                    <div className="text-[14px] font-semibold text-ink truncate">
                      {pl.name}
                    </div>
                    <div className="text-[12px] text-muted truncate mt-0.5">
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
                              <Loader2 className="w-4 h-4 text-ink animate-spin" />
                            ) : (
                              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                            )}
                          </button>
                        </div>
                        <div className="text-[14px] font-semibold text-ink truncate">
                          {pl.title}
                        </div>
                        <div className="text-[12px] text-muted truncate mt-0.5">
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
                      className="liquid-glass-pill px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reshuffle</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => playQueue(forgottenFavorites, 0)}
                      className="liquid-glass-pill px-3 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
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
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-white/12 transition-colors cursor-pointer text-left"
          >
            {pinnedKeySet.has(contextMenu.entry.key) ? (
              <>
                <PinOff className="w-3.5 h-3.5 text-sky-800" />
                <span>Unpin from Speed Dial</span>
              </>
            ) : (
              <>
                <Pin className="w-3.5 h-3.5 text-sky-800" />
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
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-white/12 transition-colors cursor-pointer text-left"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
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
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-white/12 transition-colors cursor-pointer text-left"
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
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-ink hover:bg-white/12 transition-colors cursor-pointer text-left"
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
