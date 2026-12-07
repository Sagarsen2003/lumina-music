"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import {
  ArrowLeft,
  Bell,
  Check,
  Loader2,
  Play,
  Radio,
  Shuffle,
} from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import {
  fetchCollectionCached,
  getCachedCollection,
  prefetchCollection,
  type CollectionPayload,
} from "@/lib/collection-cache";
import { warmStreamBatch } from "@/lib/stream-prefetch";
import {
  ArtworkImage,
  GlassButton,
  GlassCard,
} from "@/components/ui/LiquidGlass";
import { VirtualizedTrackList } from "@/components/VirtualizedTrackList";
import { ArtistLinks } from "@/components/ArtistLinks";

export interface CollectionTarget {
  type: "album" | "playlist" | "artist" | "synced-playlist";
  id: string;
  title: string;
  subtitle?: string;
  thumbnail?: string;
}

interface CollectionViewProps {
  target: CollectionTarget;
  onBack: () => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenPlaylist?: (playlist: PlaylistSummary) => void;
  onOpenArtist?: (artist: ArtistSummary) => void;
  onStartRadio: (track: Track) => void;
  onShowToast?: (message: string) => void;
}

export function CollectionView({
  target,
  onBack,
  onOpenAlbum,
  onOpenPlaylist,
  onOpenArtist,
  onStartRadio,
  onShowToast,
}: CollectionViewProps) {
  const { playQueue } = useAudio();
  const { isAuthenticated, isSubscribedArtist, toggleSubscribeArtist } =
    useLibrary();

  const currentKey = `${target.type}:${target.id}`;
  const cachedSync = getCachedCollection(target.type, target.id);
  const [loaded, setLoaded] = useState<{
    key: string;
    payload: CollectionPayload | null;
  } | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const showAllSongs = expandedKey === currentKey;
  const [subBusy, setSubBusy] = useState(false);
  const [subOverride, setSubOverride] = useState<{
    artistId: string;
    subscribed: boolean;
    subscriptionId: string | null;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const key = `${target.type}:${target.id}`;
    const cached = getCachedCollection(target.type, target.id);
    if (cached) {
      if (cached.tracks && cached.tracks.length > 0) {
        warmStreamBatch(cached.tracks.slice(0, 6).map((t) => t.videoId));
      }
      return;
    }

    fetchCollectionCached(target.type, target.id).then((payload) => {
      if (!cancelled) {
        setLoaded({ key, payload });
        if (payload?.tracks && payload.tracks.length > 0) {
          warmStreamBatch(payload.tracks.slice(0, 6).map((t) => t.videoId));
        }
      }
    });

    return () => {
      cancelled = true;
    };
  }, [target.type, target.id]);

  const hasFetchedMatch = loaded?.key === currentKey;
  const data = hasFetchedMatch ? loaded.payload : cachedSync;
  const loading = !hasFetchedMatch && cachedSync === null;

  const title = data?.title || target.title;
  const subtitle = data?.subtitle || target.subtitle || "";
  const thumbnail = data?.thumbnail || target.thumbnail || "";
  const tracks = data?.tracks ?? [];
  const baseThumbnail =
    target.thumbnail ||
    data?.thumbnail ||
    tracks[0]?.thumbnailHigh ||
    tracks[0]?.thumbnail ||
    "";

  const bannerCandidates = Array.from(
    new Set(
      [
        data?.bannerUrl,
        data?.thumbnail,
        tracks[0]?.thumbnailHigh,
        tracks[0]?.thumbnail,
        target.thumbnail,
      ].filter((u): u is string => Boolean(u && u.trim()))
    )
  );
  const [bannerFallbackState, setBannerFallbackState] = useState<{
    key: string;
    index: number;
  }>({ key: currentKey, index: 0 });
  const bannerIdx =
    bannerFallbackState.key === currentKey ? bannerFallbackState.index : 0;
  const bannerUrl = bannerCandidates[bannerIdx] || "";

  const resolvedArtistId =
    data?.id || (target.id.startsWith("lookup:") ? "" : target.id);

  const isSubscribed =
    subOverride?.artistId === resolvedArtistId
      ? subOverride.subscribed
      : Boolean(
          data?.isSubscribed ||
            (resolvedArtistId ? isSubscribedArtist(resolvedArtistId) : false)
        );
  const subscriptionId =
    subOverride?.artistId === resolvedArtistId
      ? subOverride.subscriptionId
      : (data?.subscriptionId ?? null);

  const handleToggleSubscribe = async () => {
    if (!resolvedArtistId || subBusy) return;
    if (!isAuthenticated) {
      onShowToast?.("Sign in with Google to subscribe to artists on YouTube Music");
      return;
    }

    setSubBusy(true);
    const result = await toggleSubscribeArtist(
      {
        browseId: resolvedArtistId,
        name: title,
        thumbnail,
      },
      subscriptionId
    );
    setSubBusy(false);

    if (result.requiresAuth) {
      onShowToast?.("Sign in with Google to subscribe to artists");
      return;
    }

    if (result.ok) {
      setSubOverride({
        artistId: resolvedArtistId,
        subscribed: result.subscribed,
        subscriptionId: result.subscriptionId,
      });
      onShowToast?.(
        result.subscribed
          ? `Subscribed to ${title}`
          : `Unsubscribed from ${title}`
      );
    } else {
      onShowToast?.("Could not update subscription right now");
    }
  };

  const isArtistView = target.type === "artist";
  const displayedTracks =
    isArtistView && !showAllSongs ? tracks.slice(0, 5) : tracks;

  return (
    <div className="space-y-7">
      {!isArtistView && (
        <button
          type="button"
          onClick={onBack}
          className="liquid-glass-pill px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      )}

      {/* Hero Header: Unboxed Feather-Masked Artist Backdrop vs Album/Playlist Card */}
      {isArtistView ? (
        <div className="relative -mx-4 sm:-mx-8 -mt-2 min-h-[320px] sm:min-h-[380px] flex flex-col justify-between overflow-hidden">
          <div className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_right,transparent_0%,black_14%,black_86%,transparent_100%)]">
            <div className="relative h-full w-full [mask-image:linear-gradient(to_bottom,transparent_0%,black_16%,black_58%,transparent_100%)]">
              {loading && !bannerUrl && !baseThumbnail && (
                <div className="absolute inset-0 ytm-shimmer opacity-60" />
              )}
              {baseThumbnail && baseThumbnail !== bannerUrl && (
                <Image
                  src={baseThumbnail}
                  alt=""
                  fill
                  unoptimized
                  priority
                  referrerPolicy="no-referrer"
                  className="object-cover object-center opacity-70 scale-[1.02]"
                />
              )}
              {bannerUrl && (
                <Image
                  key={bannerUrl}
                  src={bannerUrl}
                  alt={title}
                  fill
                  unoptimized
                  priority
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (bannerIdx + 1 < bannerCandidates.length) {
                      setBannerFallbackState({
                        key: currentKey,
                        index: bannerIdx + 1,
                      });
                    }
                  }}
                  className="object-cover object-center opacity-90 scale-[1.02]"
                />
              )}
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-r from-black/55 via-black/15 to-transparent"
              />
            </div>
          </div>

          <div className="relative z-10 px-4 sm:px-8 pt-3">
            <button
              type="button"
              onClick={onBack}
              className="liquid-glass-pill px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>

          <div className="relative z-10 px-5 sm:px-9 pb-5 pt-10 w-full space-y-4">
            <div className="space-y-1.5 max-w-2xl">
              <div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/60">
                Artist
              </div>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.65)]">
                {title}
              </h1>
              <p className="text-sm sm:text-base text-white/75">
                {data?.subscriberCountLabel
                  ? `${data.subscriberCountLabel} subscribers`
                  : subtitle || "YouTube Music Artist"}
                {tracks.length > 0 ? ` · ${tracks.length} top songs` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-1">
              {/* Direct YouTube Subscribe / Subscribed Pill */}
              <button
                type="button"
                disabled={!resolvedArtistId || subBusy}
                onClick={() => void handleToggleSubscribe()}
                className={`px-5 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 transition-[transform,colors] duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer disabled:opacity-50 ${
                  isSubscribed
                    ? "bg-white/14 hover:bg-white/22 text-white border border-white/30"
                    : "bg-white/10 hover:bg-white/18 text-white border border-white/40"
                }`}
              >
                {subBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : isSubscribed ? (
                  <Check className="w-4 h-4 text-emerald-400" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
                <span>
                  {isSubscribed ? "Subscribed" : "Subscribe"}
                  {data?.subscriberCountLabel
                    ? ` ${data.subscriberCountLabel}`
                    : ""}
                </span>
              </button>

              <GlassButton
                variant="accent"
                disabled={tracks.length === 0}
                onClick={() => {
                  const start = Math.floor(Math.random() * tracks.length);
                  playQueue(tracks, start);
                }}
                className="px-5 py-2.5 rounded-full text-sm font-semibold gap-2"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </GlassButton>

              <GlassButton
                variant="accent"
                disabled={tracks.length === 0}
                onClick={() => {
                  if (tracks[0]) onStartRadio(tracks[0]);
                }}
                className="px-5 py-2.5 rounded-full text-sm font-semibold gap-2"
              >
                <Radio className="w-4 h-4" />
                <span>Mix</span>
              </GlassButton>

              <GlassButton
                variant="pill"
                disabled={tracks.length === 0}
                onClick={() => playQueue(tracks, 0)}
                className="px-5 py-2.5 rounded-full text-sm font-medium text-white gap-2"
              >
                <Play className="w-4 h-4 fill-white" />
                <span>Play</span>
              </GlassButton>
            </div>
          </div>
        </div>
      ) : (
        <div className="liquid-glass-elevated specular-shine rounded-[32px] p-5 sm:p-8 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <ArtworkImage
            src={thumbnail}
            alt={title}
            className="w-40 h-40 sm:w-52 sm:h-52 shrink-0 shadow-[0_28px_60px_-14px_rgba(0,0,0,0.85)] border border-white/25"
            roundedClass="rounded-[24px]"
          />

          <div className="w-full sm:w-auto min-w-0 flex-1 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
              {target.type === "synced-playlist"
                ? "Synced Playlist"
                : target.type}
              {data?.year ? ` · ${data.year}` : ""}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
              {title}
            </h1>
            {subtitle && (
              <div className="text-sm sm:text-base text-white/70 flex items-center flex-wrap gap-1">
                {target.type === "album" ? (
                  <ArtistLinks artistName={subtitle} thumbnail={thumbnail} />
                ) : (
                  <span>{subtitle}</span>
                )}
                {tracks.length > 0 ? <span>· {tracks.length} tracks</span> : null}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <GlassButton
                variant="accent"
                disabled={tracks.length === 0}
                onClick={() => playQueue(tracks, 0)}
                className="px-6 py-2.5 rounded-full text-sm font-semibold gap-2"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>Play</span>
              </GlassButton>
              <GlassButton
                variant="pill"
                disabled={tracks.length === 0}
                onClick={() => {
                  const start = Math.floor(Math.random() * tracks.length);
                  playQueue(tracks, start);
                }}
                className="px-5 py-2.5 rounded-full text-sm font-medium text-white gap-2"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </GlassButton>
            </div>
          </div>
        </div>
      )}

      {/* Tracklist / Top Songs */}
      <section className="space-y-3">
        {isArtistView && (
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
              Top songs
            </h2>
            {tracks.length > 5 && (
              <button
                type="button"
                onClick={() =>
                  setExpandedKey((prev) =>
                    prev === currentKey ? null : currentKey
                  )
                }
                className="liquid-glass-pill px-3.5 py-1.5 rounded-full text-xs font-medium text-white/85 hover:text-white cursor-pointer"
              >
                {showAllSongs ? "Show less" : `Show all (${tracks.length})`}
              </button>
            )}
          </div>
        )}

        <div className="liquid-glass rounded-[28px] p-3">
          {loading ? (
            <div className="space-y-1.5 p-1">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3 px-2 py-2">
                  <div className="w-11 h-11 rounded-xl shrink-0 ytm-shimmer" />
                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="h-3.5 w-2/5 rounded ytm-shimmer" />
                    <div className="h-3 w-1/4 rounded ytm-shimmer" />
                  </div>
                  <div className="w-10 h-3 rounded ytm-shimmer" />
                </div>
              ))}
            </div>
          ) : tracks.length === 0 ? (
            <div className="py-12 text-center text-sm text-white/55">
              No playable tracks found in this collection.
            </div>
          ) : (
            <VirtualizedTrackList
              tracks={displayedTracks}
              onStartRadio={onStartRadio}
            />
          )}
        </div>
      </section>

      {/* Artist Albums */}
      {data?.albums && data.albums.length > 0 && (
        <section className="carousel-section space-y-3">
          <h2 className="text-xl font-bold text-white">Albums</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {data.albums.map((album) => (
              <GlassCard
                key={album.browseId}
                onPointerEnter={() => prefetchCollection("album", album.browseId)}
                onClick={() => onOpenAlbum(album)}
                className="w-[168px] shrink-0 p-3 cursor-pointer"
              >
                <ArtworkImage
                  src={album.thumbnail}
                  alt={album.title}
                  className="w-full aspect-square mb-2.5 shadow-xl"
                  roundedClass="rounded-[16px]"
                />
                <div className="text-sm font-semibold text-white truncate">
                  {album.title}
                </div>
                <div className="text-xs text-white/55 truncate mt-0.5">
                  {album.year ? String(album.year) : album.artist}
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Artist Singles */}
      {data?.singles && data.singles.length > 0 && (
        <section className="carousel-section space-y-3">
          <h2 className="text-xl font-bold text-white">Singles &amp; EPs</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {data.singles.map((single) => (
              <GlassCard
                key={single.browseId}
                onPointerEnter={() => prefetchCollection("album", single.browseId)}
                onClick={() => onOpenAlbum(single)}
                className="w-[168px] shrink-0 p-3 cursor-pointer"
              >
                <ArtworkImage
                  src={single.thumbnail}
                  alt={single.title}
                  className="w-full aspect-square mb-2.5 shadow-xl"
                  roundedClass="rounded-[16px]"
                />
                <div className="text-sm font-semibold text-white truncate">
                  {single.title}
                </div>
                <div className="text-xs text-white/55 truncate mt-0.5">
                  {single.year ? String(single.year) : "Single"}
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Featured On Playlists */}
      {data?.featuredOn && data.featuredOn.length > 0 && onOpenPlaylist && (
        <section className="carousel-section space-y-3">
          <h2 className="text-xl font-bold text-white">Featured on</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {data.featuredOn.map((pl) => (
              <GlassCard
                key={pl.playlistId}
                onPointerEnter={() => prefetchCollection("playlist", pl.playlistId)}
                onClick={() => onOpenPlaylist(pl)}
                className="w-[168px] shrink-0 p-3 cursor-pointer"
              >
                <ArtworkImage
                  src={pl.thumbnail}
                  alt={pl.title}
                  className="w-full aspect-square mb-2.5 shadow-xl"
                  roundedClass="rounded-[16px]"
                />
                <div className="text-sm font-semibold text-white truncate">
                  {pl.title}
                </div>
                <div className="text-xs text-white/55 truncate mt-0.5">
                  {pl.author || "Playlist"}
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Fans Might Also Like */}
      {data?.similarArtists && data.similarArtists.length > 0 && (
        <section className="carousel-section space-y-3">
          <h2 className="text-xl font-bold text-white">Fans might also like</h2>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
            {data.similarArtists.map((artist) => (
              <GlassCard
                key={artist.browseId}
                onPointerEnter={() => prefetchCollection("artist", artist.browseId)}
                onClick={() => onOpenArtist?.(artist)}
                className="w-[152px] shrink-0 p-3.5 text-center cursor-pointer"
              >
                <ArtworkImage
                  src={artist.thumbnail}
                  alt={artist.name}
                  className="w-28 h-28 mx-auto mb-2.5 shadow-xl border border-white/20"
                  roundedClass="rounded-full"
                />
                <div className="text-sm font-semibold text-white truncate">
                  {artist.name}
                </div>
                <div className="text-[11px] text-white/50 mt-0.5">Artist</div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
