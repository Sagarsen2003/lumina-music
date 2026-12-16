"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Heart,
  Loader2,
  Pause,
  Play,
  Podcast,
  Radio,
  Smile,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  ExploreEpisodeItem,
  ExploreMoodCategory,
  ExplorePagePayload,
  ExploreSubView,
  ExploreVideoItem,
  HomeSectionItem,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { fetchCollectionCached, prefetchCollection } from "@/lib/collection-cache";
import { warmStreamBatch, warmStreamUrl } from "@/lib/stream-prefetch";
import { ArtworkImage, GlassCard } from "@/components/ui/LiquidGlass";
import { ArtistLinks } from "@/components/ArtistLinks";

interface ExploreViewProps {
  subView: ActiveSubView;
  setSubView: (next: ActiveSubView) => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenArtist: (artist: ArtistSummary) => void;
  onOpenPlaylist: (playlist: PlaylistSummary) => void;
  onStartRadio: (track: Track) => void;
  onShowToast?: (message: string) => void;
}

export interface ActiveSubView {
  view: ExploreSubView;
  focus?: "videos" | "episodes";
  fromMoods?: boolean;
  params?: string;
  title?: string;
  accentColor?: string;
}

const EXPLORE_CLIENT_CACHE = new Map<string, ExplorePagePayload>();

function makeExploreCacheKey(sub: ActiveSubView): string {
  return `${sub.view}::${sub.params ?? ""}::${sub.title ?? ""}`;
}

export function prefetchExploreMain(): void {
  const key = makeExploreCacheKey({ view: "main" });
  if (EXPLORE_CLIENT_CACHE.has(key)) return;
  fetch("/api/explore")
    .then((r) => (r.ok ? (r.json() as Promise<ExplorePagePayload>) : null))
    .then((data) => {
      if (data) EXPLORE_CLIENT_CACHE.set(key, data);
    })
    .catch(() => {});
}

const CATEGORY_TILES: Array<{
  view: Exclude<ExploreSubView, "main" | "mood">;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { view: "new_releases", label: "New releases", icon: Disc3 },
  { view: "charts", label: "Charts", icon: TrendingUp },
  { view: "moods", label: "Moods and genres", icon: Smile },
  { view: "podcasts", label: "Podcasts", icon: Podcast },
];

function SectionArrowHeader({
  title,
  moreLabel,
  onMore,
  onScrollLeft,
  onScrollRight,
  rightAction,
}: {
  title: string;
  moreLabel?: string;
  onMore?: () => void;
  onScrollLeft?: () => void;
  onScrollRight?: () => void;
  rightAction?: React.ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3">
      <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
        {title}
      </h2>

      <div className="flex items-center gap-2 shrink-0">
        {rightAction}
        {onMore && (
          <button
            type="button"
            onClick={onMore}
            className="liquid-glass-pill px-3.5 py-1.5 rounded-full text-xs font-semibold text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
          >
            {moreLabel ?? "More"}
          </button>
        )}
        {onScrollLeft && onScrollRight && (
          <div className="hidden sm:flex items-center gap-1.5">
            <button
              type="button"
              onClick={onScrollLeft}
              aria-label={`Scroll ${title} left`}
              className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onScrollRight}
              aria-label={`Scroll ${title} right`}
              className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function GenreButton({
  mood,
  onClick,
  fullWidth = false,
}: {
  mood: ExploreMoodCategory;
  onClick: () => void;
  fullWidth?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={fullWidth ? "genre-tile w-full" : "genre-tile snap-start"}
      title={mood.title}
      style={{ "--genre-color": mood.colorHex } as React.CSSProperties}
    >
      <span>
        {mood.title}
      </span>
    </button>
  );
}

export function ExploreView({
  subView,
  setSubView,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  onStartRadio,
  onShowToast,
}: ExploreViewProps) {
  const { currentTrack, isPlaying, playTrack, playQueue, togglePlayPause } =
    useAudio();
  const { isLiked, toggleLike } = useLibrary();

  const activeKey = makeExploreCacheKey(subView);
  const [loadedMap, setLoadedMap] = useState<{
    key: string;
    payload: ExplorePagePayload;
  } | null>(() => {
    const cached = EXPLORE_CLIENT_CACHE.get(activeKey);
    return cached ? { key: activeKey, payload: cached } : null;
  });
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [busyPlayId, setBusyPlayId] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const albumsScrollerRef = useRef<HTMLDivElement>(null);
  const moodsScrollerRef = useRef<HTMLDivElement>(null);
  const trendingScrollerRef = useRef<HTMLDivElement>(null);
  const videosScrollerRef = useRef<HTMLDivElement>(null);
  const episodesScrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cached = EXPLORE_CLIENT_CACHE.get(activeKey);
    if (cached && retryNonce === 0) {
      const songIds = [
        ...cached.trendingTracks.slice(0, 6).map((rt) => rt.track.videoId),
        ...cached.newMusicVideos.slice(0, 3).map((v) => v.videoId),
      ];
      if (songIds.length > 0) warmStreamBatch(songIds);
      return;
    }

    let cancelled = false;
    const qs = new URLSearchParams({ view: subView.view });
    if (subView.params) qs.set("params", subView.params);
    if (subView.title) qs.set("title", subView.title);
    if (retryNonce > 0) qs.set("t", String(Date.now()));

    fetch(`/api/explore?${qs.toString()}`)
      .then((res) => {
        if (!res.ok) throw new Error("Failed loading Explore");
        return res.json() as Promise<ExplorePagePayload>;
      })
      .then((data) => {
        if (cancelled) return;
        EXPLORE_CLIENT_CACHE.set(activeKey, data);
        setLoadedMap({ key: activeKey, payload: data });
        setErrorKey(null);
        const songIds = [
          ...data.trendingTracks.slice(0, 6).map((rt) => rt.track.videoId),
          ...data.newMusicVideos.slice(0, 3).map((v) => v.videoId),
        ];
        if (songIds.length > 0) warmStreamBatch(songIds);
      })
      .catch(() => {
        if (!cancelled) setErrorKey(activeKey);
      });

    return () => {
      cancelled = true;
    };
  }, [activeKey, retryNonce, subView.params, subView.title, subView.view]);

  const data =
    loadedMap?.key === activeKey
      ? loadedMap.payload
      : (EXPLORE_CLIENT_CACHE.get(activeKey) ?? null);
  const loading = !data && errorKey !== activeKey;
  const backPage = subView.fromMoods ? "moods" : "main";
  const backLabel = subView.fromMoods ? "Moods and genres" : "Explore";

  useEffect(() => {
    if (data && subView.focus) {
      rootRef.current?.querySelector(`[data-shelf="${subView.focus}"]`)
        ?.scrollIntoView({ block: "start" });
    }
  }, [data, subView.focus]);

  const scrollHorizontally = (
    ref: React.RefObject<HTMLDivElement | null>,
    dir: -1 | 1,
    amount = 520
  ) => {
    ref.current?.scrollBy({ left: dir * amount, behavior: "auto" });
  };

  const navigateSubView = useCallback((next: ActiveSubView) => {
    setSubView(next);
    setErrorKey(null);
    setRetryNonce(0);
    rootRef.current?.closest("main")?.scrollTo({ top: 0, behavior: "auto" });
  }, [setSubView]);

  const handleOpenMood = useCallback(
    (mood: ExploreMoodCategory) => {
      if (mood.view === "charts") {
        navigateSubView({ view: "charts" });
        return;
      }
      navigateSubView({
        view: "mood",
        fromMoods: subView.view === "moods",
        params: mood.params,
        title: mood.title,
        accentColor: mood.colorHex,
      });
    },
    [navigateSubView, subView.view]
  );

  const handlePlayCollection = useCallback(
    async (
      item: HomeSectionItem,
      siblings: HomeSectionItem[] = [],
      idx = 0
    ) => {
      if (item.kind === "song" && item.track) {
        const siblingTracks = siblings
          .map((s) => s.track)
          .filter((t): t is Track => Boolean(t));
        playQueue(
          siblingTracks.length > 0 ? siblingTracks : [item.track],
          siblingTracks.length > 0
            ? Math.max(
                0,
                siblingTracks.findIndex((t) => t.videoId === item.track!.videoId)
              )
            : 0
        );
        void idx;
        return;
      }

      const key = `${item.kind}:${item.id}`;
      setBusyPlayId(key);
      try {
        const type =
          item.kind === "artist"
            ? "artist"
            : item.kind === "album"
              ? "album"
              : "playlist";
        const payload = await fetchCollectionCached(type, item.id);
        if (payload?.tracks && payload.tracks.length > 0) {
          playQueue(payload.tracks, 0);
          onShowToast?.(`Playing ${item.title}`);
        } else if (item.kind === "album" && item.album) {
          onOpenAlbum(item.album);
        } else if (item.kind === "playlist" && item.playlist) {
          onOpenPlaylist(item.playlist);
        } else if (item.kind === "artist" && item.artist) {
          onOpenArtist(item.artist);
        }
      } finally {
        setBusyPlayId((prev) => (prev === key ? null : prev));
      }
    },
    [onOpenAlbum, onOpenArtist, onOpenPlaylist, onShowToast, playQueue]
  );

  const handleSelectItem = useCallback(
    (item: HomeSectionItem, siblings: HomeSectionItem[] = []) => {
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
        onOpenPlaylist(item.playlist);
        return;
      }
      if (item.kind === "artist" && item.artist) {
        onOpenArtist(item.artist);
      }
    },
    [onOpenAlbum, onOpenArtist, onOpenPlaylist, playTrack]
  );

  const renderCard = (
    item: HomeSectionItem,
    siblings: HomeSectionItem[] = [],
    idx = 0,
    responsiveGrid = false
  ) => {
    const isArtist = item.kind === "artist";
    const isBusy = busyPlayId === `${item.kind}:${item.id}`;
    return (
      <GlassCard
        key={`ex-card-${item.kind}-${item.id}-${idx}`}
        onPointerEnter={() => {
          if (item.kind === "song" && item.track) warmStreamUrl(item.track.videoId);
          else if (item.kind === "album") prefetchCollection("album", item.id);
          else if (item.kind === "playlist") prefetchCollection("playlist", item.id);
          else if (item.kind === "artist") prefetchCollection("artist", item.id);
        }}
        onClick={() => handleSelectItem(item, siblings)}
        className={`group p-3 cursor-pointer ${
          responsiveGrid
            ? isArtist
              ? "w-full text-center"
              : "w-full"
            : isArtist
              ? "w-[154px] shrink-0 snap-start text-center"
              : "w-[164px] sm:w-[196px] shrink-0 snap-start"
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
              void handlePlayCollection(item, siblings, idx);
            }}
            aria-label={`Play ${item.title}`}
            className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/70 border border-white/30 flex items-center justify-center opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:translate-y-1 sm:group-hover:translate-y-0 transition-all shadow-xl hover:scale-105 cursor-pointer"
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
          {Boolean(item.album?.explicit || item.track?.explicit) && (
            <span className="inline-flex items-center justify-center shrink-0 w-[15px] h-[15px] rounded-[3px] bg-white/18 border border-white/25 text-[9px] font-bold text-ink leading-none">
              E
            </span>
          )}
        </div>
        <div className="text-[12px] text-muted truncate mt-0.5 min-w-0">
          {item.kind === "song" && item.track ? (
            <ArtistLinks track={item.track} />
          ) : item.kind === "album" && item.album ? (
            <span>{item.subtitle}</span>
          ) : (
            <span className="truncate">{item.subtitle}</span>
          )}
        </div>
      </GlassCard>
    );
  };

  const renderVideoCard = (vid: ExploreVideoItem, allVideos: ExploreVideoItem[], idx: number) => {
    const active = currentTrack?.videoId === vid.videoId;
    return (
      <GlassCard
        key={`ex-vid-${vid.videoId}-${idx}`}
        onPointerEnter={() => warmStreamUrl(vid.videoId)}
        onPointerDown={() => warmStreamUrl(vid.videoId)}
        onClick={() => {
          if (active) togglePlayPause();
          else {
            playQueue(
              allVideos.map((v) => v.track),
              idx
            );
          }
        }}
        className="group w-[236px] sm:w-[276px] shrink-0 snap-start p-3 cursor-pointer"
      >
        <div className="relative aspect-video w-full mb-2.5 overflow-hidden rounded-[14px]">
          <ArtworkImage
            src={vid.thumbnail}
            alt={vid.title}
            className="w-full h-full shadow-[0_14px_30px_-10px_rgba(0,0,0,0.7)]"
            roundedClass="rounded-[14px]"
          />
          <div
            className={`absolute inset-0 bg-black/40 flex items-center justify-center transition-opacity ${
              active ? "opacity-100" : "opacity-0 group-hover:opacity-100"
            }`}
          >
            <span className="w-10 h-10 rounded-full bg-black/65 border border-white/30 flex items-center justify-center">
              {active && isPlaying ? (
                <Pause className="w-4 h-4 text-white fill-white" />
              ) : (
                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
              )}
            </span>
          </div>
          {vid.track.durationLabel !== "0:00" && (
            <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white/90">
              {vid.track.durationLabel}
            </span>
          )}
        </div>
        <div className="text-[14px] font-semibold text-ink truncate leading-snug">
          {vid.title}
        </div>
        <div className="text-[12px] text-muted truncate mt-0.5">
          <ArtistLinks track={vid.track} />
        </div>
      </GlassCard>
    );
  };

  const renderEpisodeRow = (
    ep: ExploreEpisodeItem,
    allEpisodes: ExploreEpisodeItem[],
    idx: number
  ) => {
    const active = currentTrack?.videoId === ep.videoId;
    return (
      <div
        key={`ex-ep-${ep.videoId}-${idx}`}
        role="button"
        tabIndex={0}
        onPointerEnter={() => warmStreamUrl(ep.videoId)}
        onClick={() => {
          if (active) togglePlayPause();
          else {
            playQueue(
              allEpisodes.map((e) => e.track),
              idx
            );
          }
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            if (active) togglePlayPause();
            else {
              playQueue(
                allEpisodes.map((el) => el.track),
                idx
              );
            }
          }
        }}
        className={`group snap-start flex items-center gap-3 p-2.5 rounded-2xl border transition-colors cursor-pointer ${
          active
            ? "bg-white/[0.14] border-white/30"
            : "bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.08] hover:border-white/22"
        }`}
      >
        <div className="relative w-16 h-12 shrink-0 rounded-[10px] overflow-hidden">
          <ArtworkImage
            src={ep.thumbnail}
            alt={ep.title}
            className="w-full h-full"
            roundedClass="rounded-[10px]"
          />
          <div
            className={`absolute inset-0 bg-black/50 flex items-center justify-center transition-opacity ${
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
          <div className="text-[13px] font-semibold text-ink truncate">
            {ep.title}
          </div>
          <div className="text-[11px] text-muted truncate mt-0.5">
            {ep.subtitle}
          </div>
          {ep.durationText && (
            <div className="text-[10px] text-sky-800/80 font-mono mt-0.5">
              {ep.durationText}
            </div>
          )}
        </div>
      </div>
    );
  };

  if (loading) {
    const subTitleFallback =
      subView.title ||
      CATEGORY_TILES.find((t) => t.view === subView.view)?.label ||
      "";
    return (
      <div key="loading" ref={rootRef} className="space-y-8 min-w-0 w-full">
        {subView.view !== "main" ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => navigateSubView({ view: backPage })}
              className="liquid-glass-pill px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{backLabel}</span>
            </button>
            {subTitleFallback ? (
              <div className="flex items-center gap-3">
                {subView.accentColor && (
                  <span
                    className="w-3 h-8 rounded-full shrink-0"
                    style={{ backgroundColor: subView.accentColor }}
                  />
                )}
                <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-ink">
                  {subTitleFallback}
                </h1>
              </div>
            ) : (
              <div className="w-56 h-9 rounded-lg ytm-shimmer" />
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-[92px] rounded-[20px] ytm-shimmer" />
            ))}
          </div>
        )}
        <div className="space-y-3">
          <div className="w-52 h-7 rounded-lg ytm-shimmer" />
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="w-[164px] sm:w-[196px] shrink-0 space-y-2.5">
                <div className="aspect-square rounded-[16px] ytm-shimmer" />
                <div className="h-3.5 w-4/5 rounded ytm-shimmer" />
                <div className="h-3 w-3/5 rounded ytm-shimmer" />
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-3">
          <div className="w-44 h-7 rounded-lg ytm-shimmer" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-12 rounded-[12px] ytm-shimmer" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!data || errorKey === activeKey) {
    return (
      <div key={activeKey} ref={rootRef} className="space-y-6 min-w-0 w-full">
        {subView.view !== "main" && (
          <button
            type="button"
            onClick={() => navigateSubView({ view: backPage })}
            className="liquid-glass-pill px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
        )}
        <div className="liquid-glass rounded-[28px] p-10 text-center space-y-4">
          <Sparkles className="w-10 h-10 text-muted mx-auto" />
          <h2 className="text-xl font-semibold text-ink">
            Unable to load {subView.title || CATEGORY_TILES.find(tile => tile.view === subView.view)?.label || "Explore"} right now
          </h2>
          <button
            type="button"
            onClick={() => {
              setErrorKey(null);
              setRetryNonce((n) => n + 1);
            }}
            className="liquid-glass-pill px-5 py-2.5 rounded-full text-sm font-semibold text-ink cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  // Sub-view Rendering (`New releases`, `Charts`, `Moods and genres`, `Mood category`, `Podcasts`)
  if (subView.view !== "main") {
    const resolvedTitle = subView.title || data.title;
    return (
      <div key={activeKey} ref={rootRef} className="space-y-9 tab-fade-in min-w-0 w-full">
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => navigateSubView({ view: backPage })}
            className="liquid-glass-pill px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>

          <div className="flex items-center gap-3">
            {subView.accentColor && (
              <span
                className="w-3 h-8 rounded-full shrink-0"
                style={{ backgroundColor: subView.accentColor }}
              />
            )}
            <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-ink">
              {resolvedTitle}
            </h1>
          </div>
        </div>

        {/* Moods & Genres categorized grids */}
        {subView.view === "moods" && (
          <div className="space-y-8">
            {data.moodGroups.length > 0 ? (
              data.moodGroups.map((group) => (
                <section key={group.title} className="space-y-3.5">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                    {group.title}
                  </h2>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                    {group.items.map((mood) => (
                      <GenreButton
                        key={`${group.title}-${mood.params}`}
                        mood={mood}
                        fullWidth
                        onClick={() => handleOpenMood(mood)}
                      />
                    ))}
                  </div>
                </section>
              ))
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                {data.moodsAndGenres.map((mood) => (
                  <GenreButton
                    key={mood.params}
                    mood={mood}
                    fullWidth
                    onClick={() => handleOpenMood(mood)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* New Albums & Singles Responsive Grid */}
        {data.newAlbumsAndSingles.length > 0 && (
          <section className="space-y-3.5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Albums &amp; singles
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
              {data.newAlbumsAndSingles.map((item, idx) =>
                renderCard(item, data.newAlbumsAndSingles, idx, true)
              )}
            </div>
          </section>
        )}

        {/* Trending Tracks (e.g. Charts) */}
        {data.trendingTracks.length > 0 && (
          <section className="space-y-3.5">
            <SectionArrowHeader
              title="Trending songs"
              rightAction={
                <button
                  type="button"
                  onClick={() =>
                    playQueue(
                      data.trendingTracks.map((rt) => rt.track),
                      0
                    )
                  }
                  className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-ink cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Play All</span>
                </button>
              }
            />
            <div className="liquid-glass rounded-[26px] p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-2 gap-1.5">
              {data.trendingTracks.map((entry, idx) => {
                const active = currentTrack?.videoId === entry.track.videoId;
                const liked = isLiked(entry.track.videoId);
                return (
                  <div
                    key={`chart-tr-${entry.track.videoId}-${idx}`}
                    role="button"
                    tabIndex={0}
                    onPointerEnter={() => warmStreamUrl(entry.track.videoId)}
                    onClick={() => {
                      if (active) togglePlayPause();
                      else {
                        playQueue(
                          data.trendingTracks.map((rt) => rt.track),
                          idx
                        );
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        if (active) togglePlayPause();
                        else {
                          playQueue(
                            data.trendingTracks.map((rt) => rt.track),
                            idx
                          );
                        }
                      }
                    }}
                    className={`group flex items-center gap-3 px-2.5 py-2 rounded-2xl transition-colors cursor-pointer ${
                      active
                        ? "bg-white/[0.14] border border-white/25"
                        : "hover:bg-white/[0.08] border border-transparent"
                    }`}
                  >
                    <span className="w-6 text-center text-xs font-mono font-bold text-muted shrink-0">
                      {entry.rank}
                    </span>
                    <div className="relative w-11 h-11 shrink-0">
                      <ArtworkImage
                        src={entry.track.thumbnail}
                        alt={entry.track.title}
                        className="w-11 h-11"
                        roundedClass="rounded-xl"
                      />
                      <div
                        className={`absolute inset-0 rounded-xl bg-black/50 flex items-center justify-center transition-opacity ${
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
                      <div className="text-[14px] font-medium text-ink truncate">
                        {entry.track.title}
                      </div>
                      <div className="text-[12px] text-muted truncate mt-0.5">
                        <ArtistLinks track={entry.track} />
                      </div>
                    </div>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => toggleLike(entry.track)}
                        aria-label={liked ? "Unlike" : "Like"}
                        className={`p-1.5 rounded-full cursor-pointer ${
                          liked
                            ? "text-rose-800"
                            : "text-muted hover-reveal hover:text-ink"
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onStartRadio(entry.track)}
                        title="Start Radio"
                        className="inline-flex p-1.5 rounded-full text-muted hover-reveal hover:text-ink cursor-pointer"
                      >
                        <Radio className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {subView.view === "podcasts" && data.popularEpisodes.length > 0 && (
          <section data-shelf="episodes" className="space-y-3.5 scroll-mt-6">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Popular episodes
            </h2>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {data.popularEpisodes.map((ep, idx) =>
                renderEpisodeRow(ep, data.popularEpisodes, idx)
              )}
            </div>
          </section>
        )}

        {/* New Music Videos */}
        {data.newMusicVideos.length > 0 && (
          <section data-shelf="videos" className="space-y-3.5 scroll-mt-6">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Music videos
            </h2>
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory">
              {data.newMusicVideos.map((vid, idx) =>
                renderVideoCard(vid, data.newMusicVideos, idx)
              )}
            </div>
          </section>
        )}

        {/* Extra Shelves (Mood Curated Playlists, Chart Top Artists, Podcast Shows) */}
        {data.extraShelves.map((shelf) => (
          <section key={shelf.id} className="space-y-3.5">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
              {shelf.title}
            </h2>
            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory">
              {shelf.items.map((item, idx) =>
                renderCard(item, shelf.items, idx, false)
              )}
            </div>
          </section>
        ))}
      </div>
    );
  }

  // MAIN EXPLORE TAB VIEW (Matching YT Music Explore Screenshots)
  return (
    <div key={activeKey} ref={rootRef} className="space-y-10 tab-fade-in min-w-0 w-full">
      {/* 1. Top 4 Quick-Action Category Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        {CATEGORY_TILES.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.view}
              type="button"
              onClick={() => navigateSubView({ view: tile.view })}
              className="group liquid-glass-card specular-shine rounded-[18px] sm:rounded-[20px] px-4 sm:px-5 py-4 flex flex-col items-start justify-between gap-3.5 min-h-[88px] sm:min-h-[96px] text-left cursor-pointer"
            >
              <Icon className="w-5 h-5 text-ink group-hover:text-ink transition-colors" />
              <span className="text-[15px] sm:text-[17px] font-bold tracking-tight text-ink">
                {tile.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* 2. New albums and singles */}
      {data.newAlbumsAndSingles.length > 0 && (
        <section className="carousel-section space-y-3.5">
          <SectionArrowHeader
            title="New albums and singles"
            onMore={() => navigateSubView({ view: "new_releases" })}
            onScrollLeft={() => scrollHorizontally(albumsScrollerRef, -1)}
            onScrollRight={() => scrollHorizontally(albumsScrollerRef, 1)}
          />

          <div
            ref={albumsScrollerRef}
            className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
          >
            {data.newAlbumsAndSingles.map((item, idx) =>
              renderCard(item, data.newAlbumsAndSingles, idx, false)
            )}
          </div>
        </section>
      )}

      {/* 3. Moods and genres (four-row shelf) */}
      {data.moodsAndGenres.length > 0 && (
        <section className="carousel-section space-y-3.5">
          <SectionArrowHeader
            title="Moods and genres"
            onMore={() => navigateSubView({ view: "moods" })}
            onScrollLeft={() => scrollHorizontally(moodsScrollerRef, -1, 440)}
            onScrollRight={() => scrollHorizontally(moodsScrollerRef, 1, 440)}
          />

          <div
            ref={moodsScrollerRef}
            className="genre-shelf no-scrollbar"
          >
            {data.moodsAndGenres.map((mood) => (
              <GenreButton
                key={mood.params}
                mood={mood}
                onClick={() => handleOpenMood(mood)}
              />
            ))}
          </div>
        </section>
      )}

      {/* 4. Trending (Ranked 4-row column grid) */}
      {data.trendingTracks.length > 0 && (
        <section className="carousel-section space-y-3.5">
          <SectionArrowHeader
            title="Trending"
            onMore={() => navigateSubView({ view: "charts" })}
            onScrollLeft={() => scrollHorizontally(trendingScrollerRef, -1, 380)}
            onScrollRight={() => scrollHorizontally(trendingScrollerRef, 1, 380)}
            rightAction={
              <button
                type="button"
                onClick={() =>
                  playQueue(
                    data.trendingTracks.map((rt) => rt.track),
                    0
                  )
                }
                className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-semibold text-ink cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Play All</span>
              </button>
            }
          />

          <div
            ref={trendingScrollerRef}
            className="grid grid-rows-4 grid-flow-col auto-cols-[288px] sm:auto-cols-[348px] gap-x-4 gap-y-2 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
          >
            {data.trendingTracks.map((entry, idx) => {
              const active = currentTrack?.videoId === entry.track.videoId;
              const liked = isLiked(entry.track.videoId);
              return (
                <div
                  key={`ex-trend-${entry.track.videoId}-${idx}`}
                  role="button"
                  tabIndex={0}
                  onPointerEnter={() => warmStreamUrl(entry.track.videoId)}
                  onPointerDown={() => warmStreamUrl(entry.track.videoId)}
                  onClick={() => {
                    if (active) togglePlayPause();
                    else {
                      playQueue(
                        data.trendingTracks.map((rt) => rt.track),
                        idx
                      );
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      if (active) togglePlayPause();
                      else {
                        playQueue(
                          data.trendingTracks.map((rt) => rt.track),
                          idx
                        );
                      }
                    }
                  }}
                  className={`group snap-start flex items-center gap-3 px-2.5 py-2 rounded-2xl border transition-colors cursor-pointer ${
                    active
                      ? "bg-white/[0.14] border-white/30"
                      : "bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.08] hover:border-white/22"
                  }`}
                >
                  <span className="w-5 text-center text-xs font-mono font-bold text-muted shrink-0">
                    {entry.rank}
                  </span>
                  <div className="relative w-12 h-12 shrink-0">
                    <ArtworkImage
                      src={entry.track.thumbnail}
                      alt={entry.track.title}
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
                    <div
                      className={`text-[14px] font-semibold truncate leading-snug ${
                        active ? "text-sky-800" : "text-ink"
                      }`}
                    >
                      {entry.track.title}
                    </div>
                    <div className="text-[12px] text-muted truncate mt-0.5">
                      <ArtistLinks track={entry.track} />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLike(entry.track);
                    }}
                    aria-label={liked ? "Unlike song" : "Like song"}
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
      )}

      {/* 5. Popular episodes (Podcasts) */}
      {data.popularEpisodes.length > 0 && (
        <section className="carousel-section space-y-3.5">
          <SectionArrowHeader
            title="Popular episodes"
            onMore={() => navigateSubView({ view: "podcasts", focus: "episodes" })}
            onScrollLeft={() => scrollHorizontally(episodesScrollerRef, -1, 380)}
            onScrollRight={() => scrollHorizontally(episodesScrollerRef, 1, 380)}
          />

          <div
            ref={episodesScrollerRef}
            className="grid grid-rows-3 grid-flow-col auto-cols-[288px] sm:auto-cols-[356px] gap-3 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
          >
            {data.popularEpisodes.map((ep, idx) =>
              renderEpisodeRow(ep, data.popularEpisodes, idx)
            )}
          </div>
        </section>
      )}

      {/* 6. New music videos */}
      {data.newMusicVideos.length > 0 && (
        <section className="carousel-section space-y-3.5">
          <SectionArrowHeader
            title="New music videos"
            onMore={() => navigateSubView({ view: "new_releases", focus: "videos" })}
            onScrollLeft={() => scrollHorizontally(videosScrollerRef, -1)}
            onScrollRight={() => scrollHorizontally(videosScrollerRef, 1)}
          />

          <div
            ref={videosScrollerRef}
            className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
          >
            {data.newMusicVideos.map((vid, idx) =>
              renderVideoCard(vid, data.newMusicVideos, idx)
            )}
          </div>
        </section>
      )}
    </div>
  );
}
