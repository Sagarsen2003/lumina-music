"use client";

import React, { useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  History,
  Play,
  Radio,
  Shuffle,
  Sparkles,
  Trash2,
} from "lucide-react";
import type {
  AlbumSummary,
  HomeSection,
  HomeSectionItem,
  NavTab,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { shuffleTracks, useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { prefetchCollection } from "@/lib/collection-cache";
import { warmStreamBatch, warmStreamUrl } from "@/lib/stream-prefetch";
import { ArtworkImage, GlassButton, GlassCard } from "@/components/ui/LiquidGlass";
import { TrackRow } from "@/components/TrackRow";
import { ArtistLinks } from "@/components/ArtistLinks";

interface FeedViewProps {
  tab: Extract<NavTab, "home" | "new" | "radio">;
  sections: HomeSection[];
  loading: boolean;
  onRetry: () => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenPlaylist: (playlist: PlaylistSummary) => void;
  onStartRadio: (track: Track) => void;
}

const TAB_HEADER: Record<
  Extract<NavTab, "home" | "new" | "radio">,
  { title: string; subtitle: string }
> = {
  home: {
    title: "Home",
    subtitle: "Picked for your spatial listening space",
  },
  new: {
    title: "Explore",
    subtitle: "New releases, charts, moods & genres",
  },
  radio: {
    title: "Radio",
    subtitle: "Continuous genre stations & curated frequencies",
  },
};

function HorizontalCarousel({
  section,
  onSelectItem,
  onStartRadio,
}: {
  section: HomeSection;
  onSelectItem: (item: HomeSectionItem) => void;
  onStartRadio: (track: Track) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);

  const scrollBy = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 460, behavior: "auto" });
  };

  return (
    <section className="carousel-section space-y-3.5">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
            {section.title}
          </h2>
          {section.subtitle && (
            <p className="text-xs sm:text-sm text-muted mt-0.5">
              {section.subtitle}
            </p>
          )}
        </div>

        <div className="hidden sm:flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => scrollBy(-1)}
            aria-label={`Scroll ${section.title} left`}
            className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => scrollBy(1)}
            aria-label={`Scroll ${section.title} right`}
            className="liquid-glass-pill p-2 rounded-full text-secondary hover:text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        ref={scrollerRef}
        className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory"
      >
        {section.items.map((item) => (
          <GlassCard
            key={`${item.kind}-${item.id}`}
            onPointerEnter={() => {
              if (item.kind === "song" && item.track) {
                warmStreamUrl(item.track.videoId);
              } else if (item.kind === "album" && item.album) {
                prefetchCollection("album", item.album.browseId);
              } else if (item.kind === "playlist" && item.playlist) {
                prefetchCollection("playlist", item.playlist.playlistId);
              }
            }}
            onPointerDown={() => {
              if (item.kind === "song" && item.track) {
                warmStreamUrl(item.track.videoId);
              }
            }}
            onClick={() => onSelectItem(item)}
            className="group w-[168px] sm:w-[196px] shrink-0 snap-start p-3 cursor-pointer"
          >
            <div className="relative aspect-square w-full mb-3">
              <ArtworkImage
                src={item.thumbnail}
                alt={item.title}
                className="w-full h-full shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)]"
                roundedClass="rounded-[16px]"
              />
              <div className="absolute bottom-2.5 right-2.5 w-10 h-10 rounded-full bg-black/60 border border-white/25 flex items-center justify-center hover-reveal translate-y-1 group-hover:translate-y-0 transition-all shadow-xl">
                <Play className="w-4.5 h-4.5 text-white fill-white ml-0.5" />
              </div>
              {item.kind === "song" && item.track && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartRadio(item.track!);
                  }}
                  title="Start Radio"
                  className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/65 border border-white/20 flex items-center justify-center hover-reveal transition-opacity text-white/85 hover:text-white cursor-pointer"
                >
                  <Radio className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="text-[14px] font-semibold text-ink truncate leading-snug">
              {item.title}
            </div>
            <div className="text-[12px] text-muted truncate mt-0.5 flex items-center gap-1 min-w-0">
              {item.kind === "song" && item.track ? (
                <ArtistLinks track={item.track} />
              ) : item.kind === "album" && item.album ? (
                <ArtistLinks
                  artistName={item.album.artist}
                  thumbnail={item.thumbnail}
                />
              ) : (
                <span className="truncate">{item.subtitle}</span>
              )}
            </div>
          </GlassCard>
        ))}
      </div>
    </section>
  );
}

export function FeedView({
  tab,
  sections,
  loading,
  onRetry,
  onOpenAlbum,
  onOpenPlaylist,
  onStartRadio,
}: FeedViewProps) {
  const { playTrack, playQueue, playRadio, palette } = useAudio();
  const {
    recentlyPlayed,
    clearRecentlyPlayed,
  } = useLibrary();
  const header = TAB_HEADER[tab];

  // Pre-warm top visible tracks so clicking any song starts audio instantaneously
  useEffect(() => {
    const ids: string[] = [];
    for (const recent of recentlyPlayed.slice(0, 3)) {
      ids.push(recent.videoId);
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
    if (ids.length > 0) {
      warmStreamBatch(ids);
    }
  }, [sections, recentlyPlayed]);

  // Pick a compelling hero item (prefer first playlist/album, or first song)
  const heroCandidate = (() => {
    for (const sec of sections) {
      const collection = sec.items.find(
        (i) => i.kind === "playlist" || i.kind === "album"
      );
      if (collection) return { section: sec, item: collection };
    }
    if (sections[0]?.items[0]) {
      return { section: sections[0], item: sections[0].items[0] };
    }
    return null;
  })();

  const handleSelectItem = (item: HomeSectionItem, sectionItems?: HomeSectionItem[]) => {
    if (item.kind === "song" && item.track) {
      const siblingTracks = (sectionItems ?? [])
        .map((s) => s.track)
        .filter((t): t is Track => Boolean(t));
      if (tab === "radio") {
        const seed = item.track;
        const index = siblingTracks.findIndex(t => t.videoId === seed.videoId);
        const remaining = index < 0 ? siblingTracks
          : [...siblingTracks.slice(index + 1), ...siblingTracks.slice(0, index)];
        playRadio(seed, remaining);
      } else {
        playTrack(item.track, siblingTracks);
      }
      return;
    }
    if (item.kind === "album" && item.album) {
      onOpenAlbum(item.album);
      return;
    }
    if (item.kind === "playlist" && item.playlist) {
      onOpenPlaylist(item.playlist);
    }
  };

  if (loading && sections.length === 0) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-ink">
            {header.title}
          </h1>
          <p className="text-sm text-muted mt-1">{header.subtitle}</p>
        </div>

        {/* YouTube Music-style Hero Shimmer */}
        <div className="liquid-glass-elevated rounded-[32px] p-5 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="w-36 h-36 sm:w-44 sm:h-44 shrink-0 rounded-[24px] ytm-shimmer" />
          <div className="flex-1 w-full space-y-3">
            <div className="w-28 h-5 rounded-full ytm-shimmer" />
            <div className="w-3/4 max-w-md h-8 rounded-xl ytm-shimmer" />
            <div className="w-1/2 max-w-xs h-4 rounded-lg ytm-shimmer" />
            <div className="flex gap-2.5 pt-2">
              <div className="w-32 h-10 rounded-full ytm-shimmer" />
              <div className="w-28 h-10 rounded-full ytm-shimmer" />
            </div>
          </div>
        </div>

        {/* Quick Picks Track Skeleton */}
        <div className="space-y-3">
          <div className="w-40 h-6 rounded-lg ytm-shimmer" />
          <div className="liquid-glass rounded-[26px] p-3 grid grid-cols-1 md:grid-cols-2 gap-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 p-2">
                <div className="w-11 h-11 rounded-xl shrink-0 ytm-shimmer" />
                <div className="flex-1 space-y-2 min-w-0">
                  <div className="h-3.5 w-3/5 rounded ytm-shimmer" />
                  <div className="h-3 w-2/5 rounded ytm-shimmer" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Carousel Cards Skeleton */}
        <div className="space-y-3">
          <div className="w-48 h-6 rounded-lg ytm-shimmer" />
          <div className="flex gap-4 overflow-hidden">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div key={idx} className="w-[168px] sm:w-[196px] shrink-0 space-y-2.5">
                <div className="aspect-square rounded-[18px] ytm-shimmer" />
                <div className="h-3.5 w-4/5 rounded ytm-shimmer" />
                <div className="h-3 w-3/5 rounded ytm-shimmer" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (!loading && sections.length === 0) {
    return (
      <div className="liquid-glass rounded-[28px] p-10 text-center space-y-4">
        <Sparkles className="w-10 h-10 text-muted mx-auto" />
        <h2 className="text-xl font-semibold text-ink">
          Unable to load {header.title} feed
        </h2>
        <p className="text-sm text-muted max-w-md mx-auto">
          YouTube Music metadata may have timed out. Try refreshing or use the
          Search tab directly.
        </p>
        <GlassButton onClick={onRetry} className="px-5 py-2.5 rounded-full text-sm font-semibold text-ink">
          Retry Feed
        </GlassButton>
      </div>
    );
  }

  return (
    <div className="space-y-9">
      {/* Page Heading */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-ink leading-tight">
            {header.title}
          </h1>
          <p className="text-sm text-muted mt-1">{header.subtitle}</p>
        </div>
      </div>

      {/* Home Top Shelf: Recently Played */}
      {tab === "home" && recentlyPlayed.length > 0 && (
        <section className="carousel-section space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-secondary" />
              <div>
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                  Recently Played
                </h2>
              </div>
            </div>

            {recentlyPlayed.length > 0 && (
              <GlassButton
                variant="pill"
                onClick={clearRecentlyPlayed}
                className="px-3.5 py-1.5 rounded-full text-xs font-medium text-ink gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </GlassButton>
            )}
          </div>

          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory">
            {recentlyPlayed.map((track, idx) => (
              <GlassCard
                key={`recent-${track.videoId}-${idx}`}
                onPointerEnter={() => warmStreamUrl(track.videoId)}
                onPointerDown={() => warmStreamUrl(track.videoId)}
                onClick={() => playTrack(track, recentlyPlayed, idx)}
                className="group w-[156px] sm:w-[178px] shrink-0 snap-start p-3 cursor-pointer"
              >
                <div className="relative aspect-square w-full mb-2.5">
                  <ArtworkImage
                    src={track.thumbnail}
                    alt={track.title}
                    className="w-full h-full shadow-[0_18px_36px_-10px_rgba(0,0,0,0.7)]"
                    roundedClass="rounded-[16px]"
                  />
                  <div className="absolute inset-0 rounded-[16px] bg-black/30 hover-reveal transition-opacity flex items-center justify-center">
                    <span className="w-11 h-11 rounded-full bg-black/65 border border-white/25 flex items-center justify-center shadow-xl">
                      <Play className="w-5 h-5 text-white fill-white ml-0.5" />
                    </span>
                  </div>
                </div>
                <div className="text-[13px] font-semibold text-ink truncate">
                  {track.title}
                </div>
                <div className="text-[11px] text-muted truncate mt-0.5">
                  <ArtistLinks track={track} />
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Hero Featured Banner */}
      {heroCandidate && (
        <div
          onPointerEnter={() => {
            const h = heroCandidate.item;
            if (h.kind === "song" && h.track) {
              warmStreamUrl(h.track.videoId);
            } else if (h.kind === "album" && h.album) {
              prefetchCollection("album", h.album.browseId);
            } else if (h.kind === "playlist" && h.playlist) {
              prefetchCollection("playlist", h.playlist.playlistId);
            }
          }}
          onClick={() =>
            handleSelectItem(heroCandidate.item, heroCandidate.section.items)
          }
          className="relative liquid-glass-elevated specular-shine rounded-[32px] p-5 sm:p-7 overflow-hidden cursor-pointer group transition-colors duration-200 hover:border-white/25"
        >
          <div
            aria-hidden="true"
            className="absolute -right-24 -top-24 w-96 h-96 rounded-full opacity-40 transition-colors duration-1000 pointer-events-none"
            style={{
              background: `radial-gradient(circle, ${palette.vibrant} 0%, transparent 70%)`,
            }}
          />
          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center gap-6">
            <ArtworkImage
              src={heroCandidate.item.thumbnail}
              alt={heroCandidate.item.title}
              className="w-36 h-36 sm:w-44 sm:h-44 shrink-0 shadow-[0_24px_50px_-10px_rgba(0,0,0,0.85)] border border-white/25 group-hover:scale-[1.03] transition-transform duration-300"
              roundedClass="rounded-[24px]"
            />

            <div className="min-w-0 w-full sm:w-auto flex-1 space-y-3">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/12 border border-white/20 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink">
                <Sparkles className="w-3 h-3" />
                <span>Featured {heroCandidate.item.kind}</span>
              </div>

              <div className="min-w-0 w-full">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink line-clamp-2">
                  {heroCandidate.item.title}
                </h2>
                <p className="text-sm sm:text-base text-secondary mt-1 truncate">
                  {heroCandidate.item.subtitle} · {heroCandidate.section.title}
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-2.5 pt-1"
                onClick={(e) => e.stopPropagation()}
              >
                <GlassButton
                  variant="accent"
                  onClick={() =>
                    handleSelectItem(
                      heroCandidate.item,
                      heroCandidate.section.items
                    )
                  }
                  className="px-5 py-2.5 rounded-full text-sm font-semibold gap-2"
                >
                  <Play className="w-4 h-4 fill-black" />
                  <span>Listen Now</span>
                </GlassButton>

                {sections[0]?.items.some((i) => i.track) && (
                  <GlassButton
                    variant="pill"
                    onClick={() => {
                      const tracks = sections
                        .flatMap((s) => s.items)
                        .map((i) => i.track)
                        .filter((t): t is Track => Boolean(t));
                      playQueue(shuffleTracks(tracks));
                    }}
                    className="px-4 py-2.5 rounded-full text-sm font-medium text-ink gap-2"
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>Quick Mix</span>
                  </GlassButton>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Sections */}
      {sections.map((section) => {
        if (section.layout === "quick-picks") {
          const songItems = section.items
            .map((i) => i.track)
            .filter((t): t is Track => Boolean(t));
          if (songItems.length === 0) return null;

          return (
            <section key={section.id} className="carousel-section space-y-3.5">
              <div className="flex items-end justify-between">
                <div>
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
                    {section.title}
                  </h2>
                  {section.subtitle && (
                    <p className="text-xs sm:text-sm text-muted mt-0.5">
                      {section.subtitle}
                    </p>
                  )}
                </div>
                <GlassButton
                  variant="pill"
                  onClick={() => playQueue(songItems, 0)}
                  className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-ink gap-1.5"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>Play All</span>
                </GlassButton>
              </div>

              <div className="liquid-glass rounded-[26px] p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-2 gap-1">
                {songItems.slice(0, 12).map((track, idx) => (
                  <TrackRow
                    key={`${section.id}-${track.videoId}-${idx}`}
                    track={track}
                    index={idx}
                    queueContext={songItems}
                    onStartRadio={onStartRadio}
                    compact
                  />
                ))}
              </div>
            </section>
          );
        }

        return (
          <HorizontalCarousel
            key={section.id}
            section={section}
            onSelectItem={(item) => handleSelectItem(item, section.items)}
            onStartRadio={onStartRadio}
          />
        );
      })}
    </div>
  );
}
