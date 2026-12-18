"use client";

import React, { useEffect, useState } from "react";
import { ArtistHeader } from "./ArtistHeader";
import {
  ArrowLeft,
  Play,
  Shuffle,
} from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { originalsAlbum } from "@/lib/collection";
import { useAudio } from "@/context/AudioContext";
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
  type: "album" | "playlist" | "artist";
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
  const { playQueue, setExpandedPlayer } = useAudio();
  const isOriginals = target.id === originalsAlbum.browseId;

  const currentKey = `${target.type}:${target.id}`;
  const cachedSync = getCachedCollection(target.type, target.id);
  const [loaded, setLoaded] = useState<{
    key: string;
    payload: CollectionPayload | null;
  } | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const showAllSongs = expandedKey === currentKey;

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
  }, [target.type, target.id, retryCount]);

  const hasFetchedMatch = loaded?.key === currentKey;
  const data = hasFetchedMatch ? loaded.payload : cachedSync;
  const loading = !hasFetchedMatch && cachedSync === null;

  const title = data?.title || target.title;
  const subtitle = data?.subtitle || target.subtitle || "";
  const thumbnail = data?.thumbnail || target.thumbnail || "";
  const tracks = data?.tracks ?? [];
  const isArtistView = target.type === "artist";
  const displayedTracks =
    isArtistView && !showAllSongs ? tracks.slice(0, 5) : tracks;

  return (
    <div className={isArtistView ? "artist-page space-y-7" : "space-y-7"}>
      {!isArtistView && (
        <button
          type="button"
          onClick={onBack}
          className="liquid-glass-pill px-4 py-2 rounded-full inline-flex items-center gap-2 text-xs font-medium text-ink transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      )}

      {isArtistView ? (
        <ArtistHeader key={currentKey} target={target} data={data} loading={loading}
          onBack={onBack} onStartRadio={onStartRadio} onShowToast={onShowToast} />
      ) : (
        <div className="liquid-glass-elevated specular-shine rounded-[32px] p-5 sm:p-8 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <ArtworkImage
            src={thumbnail}
            alt={title}
            className="w-40 h-40 sm:w-52 sm:h-52 shrink-0 shadow-[0_28px_60px_-14px_rgba(0,0,0,0.85)] border border-white/25"
            roundedClass="rounded-[24px]"
          />

          <div className="w-full sm:w-auto min-w-0 flex-1 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
              {target.type}
              {data?.year ? ` · ${data.year}` : ""}
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-ink">
              {title}
            </h1>
            {subtitle && (
              <div className="text-sm sm:text-base text-secondary flex items-center flex-wrap gap-1">
                {target.type === "album" && !isOriginals ? (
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
                onClick={() => {
                  playQueue(tracks, 0);
                  if (isOriginals) setExpandedPlayer(true);
                }}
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
                className="px-5 py-2.5 rounded-full text-sm font-medium text-ink gap-2"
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
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink">
              Top songs
            </h2>
            {tracks.length > 5 && (
              <button
                type="button"
                aria-expanded={showAllSongs}
                onClick={() =>
                  setExpandedKey((prev) =>
                    prev === currentKey ? null : currentKey
                  )
                }
                className="liquid-glass-pill px-3.5 py-1.5 rounded-full text-xs font-medium text-ink cursor-pointer"
              >
                {showAllSongs ? "Show less" : `Show all (${tracks.length})`}
              </button>
            )}
          </div>
        )}

        <div className={isArtistView ? "artist-songs" : "liquid-glass rounded-[28px] p-3"}>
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
            <div className="py-12 text-center text-sm text-muted">
              {target.type === "album" ? (
                <>
                  <p>Couldn’t load this album’s tracks.</p>
                  <button type="button" className="liquid-glass-pill mt-3 px-5 py-2 rounded-full text-ink font-semibold cursor-pointer"
                    onClick={() => {
                      setLoaded(null);
                      setRetryCount(count => count + 1);
                    }}>
                    Retry album
                  </button>
                </>
              ) : "No playable tracks found in this collection."}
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
          <h2 className="text-xl font-bold text-ink">Albums</h2>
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
                <div className="text-sm font-semibold text-ink truncate">
                  {album.title}
                </div>
                <div className="text-xs text-muted truncate mt-0.5">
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
          <h2 className="text-xl font-bold text-ink">Singles &amp; EPs</h2>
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
                <div className="text-sm font-semibold text-ink truncate">
                  {single.title}
                </div>
                <div className="text-xs text-muted truncate mt-0.5">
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
          <h2 className="text-xl font-bold text-ink">Featured on</h2>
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
                <div className="text-sm font-semibold text-ink truncate">
                  {pl.title}
                </div>
                <div className="text-xs text-muted truncate mt-0.5">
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
          <h2 className="text-xl font-bold text-ink">Fans might also like</h2>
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
                <div className="text-sm font-semibold text-ink truncate">
                  {artist.name}
                </div>
                <div className="text-[11px] text-muted mt-0.5">Artist</div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
