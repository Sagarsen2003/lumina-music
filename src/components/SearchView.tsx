"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  Disc,
  Heart,
  Library,
  ListMusic,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  Search as SearchIcon,
  Shuffle,
  Sparkles,
  User,
  Video,
  X,
} from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  SearchSuggestionsResponse,
  Track,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { fetchCollectionCached, prefetchCollection } from "@/lib/collection-cache";
import { warmStreamBatch, warmStreamUrl } from "@/lib/stream-prefetch";
import { ArtworkImage, GlassButton, GlassCard } from "@/components/ui/LiquidGlass";
import { TrackRow } from "@/components/TrackRow";
import { ArtistLinks } from "@/components/ArtistLinks";

interface SearchViewProps {
  query: string;
  onQueryChange: (nextQuery: string) => void;
  onOpenAlbum: (album: AlbumSummary) => void;
  onOpenArtist: (artist: ArtistSummary) => void;
  onOpenPlaylist: (playlist: PlaylistSummary) => void;
  onOpenSyncedPlaylist?: (playlist: PlaylistSummary) => void;
  onOpenLibraryPlaylist?: (playlistId: string) => void;
  onStartRadio: (track: Track) => void;
}

type SearchScope = "ytmusic" | "library";
type YtmFilterChip = "all" | "songs" | "videos" | "artists" | "albums" | "playlists";
type LibraryFilterChip = "all" | "songs" | "playlists" | "albums" | "artists";

const YTM_FILTERS: Array<{ id: YtmFilterChip; label: string }> = [
  { id: "songs", label: "Songs" },
  { id: "videos", label: "Videos" },
  { id: "artists", label: "Artists" },
  { id: "albums", label: "Albums" },
  { id: "playlists", label: "Featured playlists" },
];

const LIBRARY_FILTERS: Array<{ id: LibraryFilterChip; label: string }> = [
  { id: "songs", label: "Songs" },
  { id: "playlists", label: "Playlists" },
  { id: "albums", label: "Albums" },
  { id: "artists", label: "Artists" },
];

const DISCOVERY_CHIPS = [
  "Synthwave Night Drive",
  "Daft Punk",
  "The Weeknd",
  "Lo-Fi Chill Beats",
  "Spatial Ambient",
  "Arctic Monkeys",
  "Fred V",
  "Late Night Jazz",
];

const SEARCH_RESULT_CACHE = new Map<string, SearchSuggestionsResponse>();

/** YouTube Music Video row with widescreen thumbnail & clickable artists. */
function VideoResultRow({
  video,
  queueContext,
  onStartRadio,
}: {
  video: Track;
  queueContext: Track[];
  onStartRadio: (track: Track) => void;
}) {
  const { currentTrack, isPlaying, playTrack, togglePlayPause } = useAudio();
  const { isLiked, toggleLike } = useLibrary();

  const active = currentTrack?.videoId === video.videoId;
  const liked = isLiked(video.videoId);

  return (
    <div
      role="button"
      tabIndex={0}
      onPointerEnter={() => warmStreamUrl(video.videoId)}
      onPointerDown={() => warmStreamUrl(video.videoId)}
      onClick={() => {
        if (active) togglePlayPause();
        else playTrack(video, queueContext);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          if (active) togglePlayPause();
          else playTrack(video, queueContext);
        }
      }}
      className={`group flex items-center gap-3.5 px-3 py-2 rounded-2xl transition-colors cursor-pointer ${
        active
          ? "bg-white/[0.14] border border-white/25"
          : "hover:bg-white/[0.08] border border-transparent hover:border-white/10"
      }`}
    >
      <div className="relative w-24 sm:w-28 aspect-video shrink-0 rounded-xl overflow-hidden bg-black/40 border border-white/15">
        <ArtworkImage
          src={video.thumbnailHigh || video.thumbnail}
          alt={video.title}
          className="w-full h-full"
          roundedClass="rounded-xl"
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
        {video.durationLabel !== "0:00" && (
          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-mono text-white/90">
            {video.durationLabel}
          </span>
        )}
      </div>

      <div className="min-w-0 flex-1">
        <div className="text-[14px] font-medium text-white truncate">
          {video.title}
        </div>
        <div className="text-[12px] text-white/60 truncate mt-0.5 flex items-center gap-1">
          <Video className="w-3 h-3 text-white/45 shrink-0" />
          <ArtistLinks track={video} />
        </div>
      </div>

      <div
        className="flex items-center gap-1 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => toggleLike(video)}
          aria-label={liked ? "Unlike" : "Like"}
          className={`p-1.5 rounded-full transition-colors cursor-pointer ${
            liked
              ? "text-rose-400 opacity-100"
              : "text-white/50 hover-reveal hover:text-white"
          }`}
        >
          <Heart className={`w-4 h-4 ${liked ? "fill-rose-400" : ""}`} />
        </button>
        <button
          type="button"
          onClick={() => onStartRadio(video)}
          aria-label="Start Radio"
          className="inline-flex p-1.5 rounded-full text-white/50 hover-reveal hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <Radio className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/** YouTube Music-style Search tab with YT MUSIC / LIBRARY scopes & filter pills. */
export function SearchView({
  query,
  onQueryChange,
  onOpenAlbum,
  onOpenArtist,
  onOpenPlaylist,
  onOpenSyncedPlaylist,
  onOpenLibraryPlaylist,
  onStartRadio,
}: SearchViewProps) {
  const { playTrack, playQueue } = useAudio();
  const {
    likedSongs,
    playlists,
    syncedPlaylists,
    personalMixes,
    savedAlbums,
    subscribedArtists,
  } = useLibrary();

  const [scope, setScope] = useState<SearchScope>("ytmusic");
  const [ytmFilter, setYtmFilter] = useState<YtmFilterChip>("all");
  const [libFilter, setLibFilter] = useState<LibraryFilterChip>("all");
  const [busyPlayId, setBusyPlayId] = useState<string | null>(null);
  const [searchRetryNonce, setSearchRetryNonce] = useState(0);

  const [settledSearch, setSettledSearch] = useState<{
    query: string;
    data: SearchSuggestionsResponse | null;
    failed?: boolean;
  }>({ query: "", data: null });

  const trimmed = query.trim();
  const cachedDirect = trimmed
    ? SEARCH_RESULT_CACHE.get(trimmed.toLowerCase()) ?? null
    : null;

  useEffect(() => {
    if (!trimmed || scope !== "ytmusic") return;
    if (SEARCH_RESULT_CACHE.has(trimmed.toLowerCase()) && searchRetryNonce === 0) {
      const hit = SEARCH_RESULT_CACHE.get(trimmed.toLowerCase())!;
      if (hit.songs && hit.songs.length > 0) {
        warmStreamBatch(hit.songs.slice(0, 2).map((s) => s.videoId));
      }
      return;
    }

    const controller = new AbortController();

    const timer = window.setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, {
        signal: controller.signal,
      })
        .then((res) => (res.ok ? (res.json() as Promise<SearchSuggestionsResponse>) : null))
        .then((data) => {
          if (!controller.signal.aborted) {
            if (data) {
              if (SEARCH_RESULT_CACHE.size > 60) SEARCH_RESULT_CACHE.clear();
              SEARCH_RESULT_CACHE.set(trimmed.toLowerCase(), data);
              setSettledSearch({ query: trimmed, data, failed: false });
              if (data.songs && data.songs.length > 0) {
                warmStreamBatch(data.songs.slice(0, 2).map((s) => s.videoId));
              }
            } else {
              setSettledSearch({ query: trimmed, data: null, failed: true });
            }
          }
        })
        .catch((err) => {
          if (err?.name !== "AbortError") {
            console.error("Search fetch failed", err);
            setSettledSearch({ query: trimmed, data: null, failed: true });
          }
        });
    }, 150);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, scope, searchRetryNonce]);

  const loading =
    scope === "ytmusic" &&
    Boolean(trimmed) &&
    !cachedDirect &&
    settledSearch.query !== trimmed;

  const searchFailed =
    scope === "ytmusic" &&
    Boolean(trimmed) &&
    !cachedDirect &&
    settledSearch.query === trimmed &&
    Boolean(settledSearch.failed);

  const results = trimmed
    ? (cachedDirect ??
        (settledSearch.query === trimmed ? settledSearch.data : null))
    : null;

  const setQuery = onQueryChange;

  // Library instant local/synced filtering
  const libraryMatches = useMemo(() => {
    const q = trimmed.toLowerCase();
    const seenVideo = new Set<string>();
    const allLibTracks: Track[] = [];
    for (const track of [
      ...likedSongs,
      ...playlists.flatMap((pl) => pl.tracks),
    ]) {
      if (!track?.videoId || seenVideo.has(track.videoId)) continue;
      seenVideo.add(track.videoId);
      allLibTracks.push(track);
    }

    const matchStr = (s?: string | null) =>
      !q || (s ?? "").toLowerCase().includes(q);

    const songs = allLibTracks.filter(
      (t) =>
        matchStr(t.title) || matchStr(t.artist) || matchStr(t.album?.name)
    );
    const localPls = playlists.filter((pl) => matchStr(pl.name));
    const cloudPls = [...syncedPlaylists, ...personalMixes].filter(
      (pl) => matchStr(pl.title) || matchStr(pl.author)
    );
    const albums = savedAlbums.filter(
      (a) => matchStr(a.title) || matchStr(a.artist)
    );
    const artists = subscribedArtists.filter((a) => matchStr(a.name));

    return { songs, localPls, cloudPls, albums, artists };
  }, [
    trimmed,
    likedSongs,
    playlists,
    syncedPlaylists,
    personalMixes,
    savedAlbums,
    subscribedArtists,
  ]);

  const handleOpenTopResult = () => {
    const top = results?.topResult;
    if (!top) return;
    if ((top.kind === "song" || top.kind === "video") && top.track) {
      playTrack(
        top.track,
        top.kind === "video" ? results?.videos : results?.songs
      );
    } else if (top.kind === "album" && top.album) {
      onOpenAlbum(top.album);
    } else if (top.kind === "artist" && top.artist) {
      onOpenArtist(top.artist);
    } else if (top.kind === "playlist" && top.playlist) {
      onOpenPlaylist(top.playlist);
    }
  };

  const handleShuffleTopResult = async () => {
    const top = results?.topResult;
    if (!top) return;
    if ((top.kind === "song" || top.kind === "video") && top.track) {
      const pool =
        top.kind === "video"
          ? results?.videos ?? [top.track]
          : results?.songs ?? [top.track];
      playQueue(pool, 0);
      return;
    }

    const targetType =
      top.kind === "album"
        ? "album"
        : top.kind === "artist"
          ? "artist"
          : "playlist";
    const targetId =
      top.album?.browseId ||
      top.artist?.browseId ||
      top.playlist?.playlistId ||
      "";
    if (!targetId) return;

    setBusyPlayId(`top-${targetId}`);
    try {
      const payload = await fetchCollectionCached(targetType, targetId);
      if (payload?.tracks && payload.tracks.length > 0) {
        const shuffled = [...payload.tracks].sort(() => Math.random() - 0.5);
        playQueue(shuffled, 0);
      }
    } finally {
      setBusyPlayId(null);
    }
  };

  const handleQuickPlayCollection = async (
    type: "album" | "playlist" | "artist" | "synced-playlist",
    id: string,
    fallbackOpen: () => void
  ) => {
    setBusyPlayId(`${type}:${id}`);
    try {
      const payload = await fetchCollectionCached(type, id);
      if (payload?.tracks && payload.tracks.length > 0) {
        playQueue(payload.tracks, 0);
      } else {
        fallbackOpen();
      }
    } finally {
      setBusyPlayId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Mobile Inline Search Box */}
      <form
        onSubmit={(e) => e.preventDefault()}
        className="sm:hidden liquid-glass-search specular-shine rounded-full px-3.5 py-2.5 flex items-center gap-2.5"
      >
        <SearchIcon className="w-4 h-4 text-white/60 shrink-0" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Search songs, artists, albums…"
          aria-label="Search songs, artists, albums"
          className="flex-1 bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none min-w-0"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange("")}
            aria-label="Clear search"
            className="p-1 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </form>

      {/* YTM Scope Tabs: YT MUSIC | LIBRARY */}
      <div className="border-b border-white/12 flex items-center gap-6 sm:gap-8">
        {(
          [
            { id: "ytmusic", label: "YT MUSIC" },
            { id: "library", label: "LIBRARY" },
          ] as const
        ).map((tab) => {
          const active = scope === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setScope(tab.id)}
              className={`relative pb-3 text-[13px] font-semibold tracking-[0.06em] transition-colors cursor-pointer ${
                active
                  ? "text-white"
                  : "text-white/50 hover:text-white/80"
              }`}
            >
              {tab.label}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.65)]" />
              )}
            </button>
          );
        })}

        {loading && (
          <Loader2 className="w-4 h-4 text-white/65 animate-spin ml-auto mb-2.5 shrink-0" />
        )}
      </div>

      {/* Category Filter Pills Row (Replicating YT Music Search Chips) */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {scope === "ytmusic"
          ? YTM_FILTERS.map((chip) => {
              const active = ytmFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    setYtmFilter((prev) =>
                      prev === chip.id ? "all" : chip.id
                    )
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                    active
                      ? "bg-white text-black border-white font-semibold shadow-sm"
                      : "bg-white/[0.08] hover:bg-white/[0.15] text-white/85 border-white/[0.12]"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })
          : LIBRARY_FILTERS.map((chip) => {
              const active = libFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() =>
                    setLibFilter((prev) =>
                      prev === chip.id ? "all" : chip.id
                    )
                  }
                  className={`px-3.5 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                    active
                      ? "bg-white text-black border-white font-semibold shadow-sm"
                      : "bg-white/[0.08] hover:bg-white/[0.15] text-white/85 border-white/[0.12]"
                  }`}
                >
                  {chip.label}
                </button>
              );
            })}
      </div>

      {/* =========================================================
          SCOPE 1: YT MUSIC SEARCH
          ========================================================= */}
      {scope === "ytmusic" && (
        <>
          {/* Live Autocomplete Suggestions */}
          {trimmed && results && results.suggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {results.suggestions.map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  onClick={() => setQuery(suggestion)}
                  className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1.5 text-xs font-medium text-white/80 hover:text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
                >
                  <SearchIcon className="w-3 h-3 text-white/50" />
                  <span>{suggestion}</span>
                </button>
              ))}
            </div>
          )}

          {/* Empty Query Discovery */}
          {!trimmed && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-white/50">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Trending Searches &amp; Vibes</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {DISCOVERY_CHIPS.map((chip, idx) => (
                  <GlassCard
                    key={chip}
                    onClick={() => setQuery(chip)}
                    className="p-4 h-24 flex flex-col justify-between cursor-pointer"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-widest text-white/45">
                      0{idx + 1} · Search
                    </span>
                    <span className="text-sm sm:text-base font-semibold text-white">
                      {chip}
                    </span>
                  </GlassCard>
                ))}
              </div>
            </div>
          )}

          {/* Cold Search Skeleton Shimmer */}
          {trimmed && loading && !results && (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="w-28 h-5 rounded-lg ytm-shimmer" />
                <div className="liquid-glass-elevated rounded-[24px] p-5 flex items-center gap-5">
                  <div className="w-24 h-24 rounded-full ytm-shimmer shrink-0" />
                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="w-40 max-w-full h-6 rounded-lg ytm-shimmer" />
                    <div className="w-32 max-w-full h-4 rounded ytm-shimmer" />
                    <div className="flex flex-wrap gap-2 pt-1">
                      <div className="w-24 h-9 rounded-full ytm-shimmer" />
                      <div className="w-24 h-9 rounded-full ytm-shimmer" />
                    </div>
                  </div>
                </div>
              </div>
              <div className="liquid-glass rounded-[24px] p-3 space-y-2">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div key={idx} className="flex items-center gap-3 p-1.5">
                    <div className="w-11 h-11 rounded-xl shrink-0 ytm-shimmer" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-1/2 rounded ytm-shimmer" />
                      <div className="h-3 w-1/3 rounded ytm-shimmer" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Search Failure Retry Fallback */}
          {trimmed && searchFailed && !results && (
            <div className="liquid-glass rounded-[28px] p-8 text-center space-y-3">
              <p className="text-base font-semibold text-white">
                Unable to load search results right now
              </p>
              <button
                type="button"
                onClick={() => {
                  setSettledSearch({ query: "", data: null, failed: false });
                  setSearchRetryNonce((n) => n + 1);
                }}
                className="liquid-glass-pill px-5 py-2 rounded-full text-xs font-semibold text-white hover:bg-white/15 cursor-pointer"
              >
                Retry Search
              </button>
            </div>
          )}

          {/* YT Music Structured Search Results */}
          {trimmed && results && (
            <div className="space-y-8">
              {/* ALL VIEW (Official YTM Top Result + Sections) */}
              {ytmFilter === "all" && (
                <>
                  {/* Top Result (YTM Full-Width / Hero Card) */}
                  {results.topResult && (
                    <section className="space-y-3">
                      <h2 className="text-xl font-bold tracking-tight text-white">
                        Top result
                      </h2>
                      <GlassCard
                        variant="elevated"
                        onPointerEnter={() => {
                          const top = results.topResult;
                          if (!top) return;
                          if (top.track) warmStreamUrl(top.track.videoId);
                          else if (top.album)
                            prefetchCollection("album", top.album.browseId);
                          else if (top.artist)
                            prefetchCollection("artist", top.artist.browseId);
                          else if (top.playlist)
                            prefetchCollection(
                              "playlist",
                              top.playlist.playlistId
                            );
                        }}
                        onClick={handleOpenTopResult}
                        className="p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5 cursor-pointer"
                      >
                        <div className="flex items-center gap-4 sm:gap-5 min-w-0 w-full sm:w-auto sm:flex-1">
                          <ArtworkImage
                            src={
                              results.topResult.track?.thumbnail ||
                              results.topResult.album?.thumbnail ||
                              results.topResult.artist?.thumbnail ||
                              results.topResult.playlist?.thumbnail
                            }
                            alt="Top result"
                            className="w-20 h-20 sm:w-24 sm:h-24 shrink-0 shadow-2xl"
                            roundedClass={
                              results.topResult.kind === "artist"
                                ? "rounded-full"
                                : "rounded-[18px]"
                            }
                          />

                          <div className="min-w-0 space-y-1">
                            <div className="text-xl sm:text-2xl font-bold text-white truncate">
                              {results.topResult.track?.title ||
                                results.topResult.album?.title ||
                                results.topResult.artist?.name ||
                                results.topResult.playlist?.title}
                            </div>

                            <div className="text-sm text-white/65 truncate flex items-center gap-1.5 flex-wrap">
                              <span className="capitalize text-white/55">
                                {results.topResult.kind}
                              </span>
                              <span>·</span>
                              {results.topResult.track ? (
                                <ArtistLinks track={results.topResult.track} />
                              ) : results.topResult.album ? (
                                <ArtistLinks
                                  artistName={results.topResult.album.artist}
                                  thumbnail={results.topResult.album.thumbnail}
                                />
                              ) : results.topResult.artist ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenArtist(results.topResult!.artist!);
                                  }}
                                  className="hover:text-white transition-colors cursor-pointer"
                                >
                                  View artist profile
                                </button>
                              ) : (
                                <span>
                                  {results.topResult.playlist?.author ||
                                    "YouTube Music"}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div
                          className="flex items-center gap-2.5 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <GlassButton
                            variant="accent"
                            onClick={() => void handleShuffleTopResult()}
                            className="px-4 py-2 rounded-full text-xs sm:text-sm font-semibold gap-1.5"
                          >
                            {busyPlayId?.startsWith("top-") ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : results.topResult.kind === "song" ||
                              results.topResult.kind === "video" ? (
                              <Play className="w-4 h-4 fill-black" />
                            ) : (
                              <Shuffle className="w-4 h-4" />
                            )}
                            <span>
                              {results.topResult.kind === "song" ||
                              results.topResult.kind === "video"
                                ? "Play"
                                : "Shuffle"}
                            </span>
                          </GlassButton>

                          {results.topResult.track && (
                            <GlassButton
                              variant="pill"
                              onClick={() =>
                                onStartRadio(results.topResult!.track!)
                              }
                              className="px-4 py-2 rounded-full text-xs sm:text-sm font-medium text-white gap-1.5"
                            >
                              <Radio className="w-4 h-4" />
                              <span>Radio</span>
                            </GlassButton>
                          )}
                        </div>
                      </GlassCard>
                    </section>
                  )}

                  {/* Songs List */}
                  {results.songs.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-xl font-bold tracking-tight text-white">
                          Songs
                        </h2>
                        {results.songs.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setYtmFilter("songs")}
                            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
                          >
                            <span>Show all</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="liquid-glass rounded-[24px] p-2 space-y-0.5">
                        {results.songs.slice(0, 5).map((song, idx) => (
                          <TrackRow
                            key={`ytm-song-${idx}-${song.videoId}`}
                            track={song}
                            index={idx}
                            queueContext={results.songs}
                            onStartRadio={onStartRadio}
                            compact
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Videos List */}
                  {results.videos && results.videos.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-xl font-bold tracking-tight text-white">
                          Videos
                        </h2>
                        {results.videos.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setYtmFilter("videos")}
                            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
                          >
                            <span>Show all</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="liquid-glass rounded-[24px] p-2 space-y-0.5">
                        {results.videos.slice(0, 4).map((video, idx) => (
                          <VideoResultRow
                            key={`ytm-vid-${idx}-${video.videoId}`}
                            video={video}
                            queueContext={results.videos}
                            onStartRadio={onStartRadio}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Artists */}
                  {results.artists.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <User className="w-4 h-4 text-white/60" />
                          <h2 className="text-xl font-bold tracking-tight text-white">
                            Artists
                          </h2>
                        </div>
                        {results.artists.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setYtmFilter("artists")}
                            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
                          >
                            <span>Show all</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                        {results.artists.map((artist, idx) => (
                          <GlassCard
                            key={`ytm-art-${idx}-${artist.browseId}`}
                            onPointerEnter={() =>
                              prefetchCollection("artist", artist.browseId)
                            }
                            onClick={() => onOpenArtist(artist)}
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
                            <div className="text-[11px] text-white/50 mt-0.5">
                              Artist
                            </div>
                          </GlassCard>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Albums */}
                  {results.albums.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <Disc className="w-4 h-4 text-white/60" />
                          <h2 className="text-xl font-bold tracking-tight text-white">
                            Albums
                          </h2>
                        </div>
                        {results.albums.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setYtmFilter("albums")}
                            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
                          >
                            <span>Show all</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                        {results.albums.map((album, idx) => (
                          <GlassCard
                            key={`ytm-alb-${idx}-${album.browseId}`}
                            onPointerEnter={() =>
                              prefetchCollection("album", album.browseId)
                            }
                            onClick={() => onOpenAlbum(album)}
                            className="group w-[168px] shrink-0 p-3 cursor-pointer"
                          >
                            <div className="relative aspect-square mb-2.5">
                              <ArtworkImage
                                src={album.thumbnail}
                                alt={album.title}
                                className="w-full h-full shadow-xl"
                                roundedClass="rounded-[16px]"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleQuickPlayCollection(
                                    "album",
                                    album.browseId,
                                    () => onOpenAlbum(album)
                                  );
                                }}
                                aria-label={`Play ${album.title}`}
                                className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-black/70 border border-white/25 flex items-center justify-center hover-reveal transition-opacity cursor-pointer"
                              >
                                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                              </button>
                            </div>
                            <div className="text-sm font-semibold text-white truncate">
                              {album.title}
                            </div>
                            <div className="text-xs text-white/55 truncate mt-0.5 flex items-center gap-1">
                              <ArtistLinks
                                artistName={album.artist}
                                thumbnail={album.thumbnail}
                              />
                              {album.year ? (
                                <span className="shrink-0">· {album.year}</span>
                              ) : null}
                            </div>
                          </GlassCard>
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Featured Playlists */}
                  {results.playlists.length > 0 && (
                    <section className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h2 className="text-xl font-bold tracking-tight text-white">
                          Featured playlists
                        </h2>
                        {results.playlists.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setYtmFilter("playlists")}
                            className="liquid-glass-pill px-3.5 py-1.5 rounded-full inline-flex items-center gap-1 text-xs font-medium text-white/80 hover:text-white cursor-pointer"
                          >
                            <span>Show all</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                        {results.playlists.map((pl, idx) => (
                          <GlassCard
                            key={`ytm-pl-${idx}-${pl.playlistId}`}
                            onPointerEnter={() =>
                              prefetchCollection("playlist", pl.playlistId)
                            }
                            onClick={() => onOpenPlaylist(pl)}
                            className="group w-[168px] shrink-0 p-3 cursor-pointer"
                          >
                            <div className="relative aspect-square mb-2.5">
                              <ArtworkImage
                                src={pl.thumbnail}
                                alt={pl.title}
                                className="w-full h-full shadow-xl"
                                roundedClass="rounded-[16px]"
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleQuickPlayCollection(
                                    "playlist",
                                    pl.playlistId,
                                    () => onOpenPlaylist(pl)
                                  );
                                }}
                                aria-label={`Play ${pl.title}`}
                                className="absolute bottom-2 right-2 w-9 h-9 rounded-full bg-black/70 border border-white/25 flex items-center justify-center hover-reveal transition-opacity cursor-pointer"
                              >
                                <Play className="w-4 h-4 text-white fill-white ml-0.5" />
                              </button>
                            </div>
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
                </>
              )}

              {/* DEDICATED FILTERED VIEWS */}
              {ytmFilter === "songs" && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-white">Songs</h2>
                    {results.songs.length > 0 && (
                      <GlassButton
                        variant="pill"
                        onClick={() => playQueue(results.songs, 0)}
                        className="px-4 py-1.5 rounded-full text-xs font-semibold gap-1.5 text-white"
                      >
                        <Play className="w-3.5 h-3.5 fill-white" />
                        <span>Play all</span>
                      </GlassButton>
                    )}
                  </div>
                  <div className="liquid-glass rounded-[24px] p-2.5 space-y-0.5">
                    {results.songs.length === 0 ? (
                      <div className="p-8 text-center text-sm text-white/55">
                        No songs matched &ldquo;{trimmed}&rdquo;.
                      </div>
                    ) : (
                      results.songs.map((song, idx) => (
                        <TrackRow
                          key={`f-song-${idx}-${song.videoId}`}
                          track={song}
                          index={idx}
                          queueContext={results.songs}
                          onStartRadio={onStartRadio}
                        />
                      ))
                    )}
                  </div>
                </section>
              )}

              {ytmFilter === "videos" && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-white">Videos</h2>
                  <div className="liquid-glass rounded-[24px] p-2.5 space-y-1">
                    {!results.videos || results.videos.length === 0 ? (
                      <div className="p-8 text-center text-sm text-white/55">
                        No videos matched &ldquo;{trimmed}&rdquo;.
                      </div>
                    ) : (
                      results.videos.map((video, idx) => (
                        <VideoResultRow
                          key={`f-vid-${idx}-${video.videoId}`}
                          video={video}
                          queueContext={results.videos}
                          onStartRadio={onStartRadio}
                        />
                      ))
                    )}
                  </div>
                </section>
              )}

              {ytmFilter === "artists" && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-white">Artists</h2>
                  <div className="liquid-glass rounded-[24px] p-2.5 space-y-1">
                    {results.artists.length === 0 ? (
                      <div className="p-8 text-center text-sm text-white/55">
                        No artists matched &ldquo;{trimmed}&rdquo;.
                      </div>
                    ) : (
                      results.artists.map((artist, idx) => (
                        <div
                          key={`f-art-${idx}-${artist.browseId}`}
                          role="button"
                          tabIndex={0}
                          onPointerEnter={() =>
                            prefetchCollection("artist", artist.browseId)
                          }
                          onClick={() => onOpenArtist(artist)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onOpenArtist(artist);
                            }
                          }}
                          className="flex items-center justify-between gap-4 px-3 py-2.5 rounded-2xl hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <ArtworkImage
                              src={artist.thumbnail}
                              alt={artist.name}
                              className="w-12 h-12 shrink-0 border border-white/20"
                              roundedClass="rounded-full"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {artist.name}
                              </div>
                              <div className="text-xs text-white/55">Artist</div>
                            </div>
                          </div>
                          <span className="liquid-glass-pill px-3.5 py-1.5 rounded-full text-xs text-white/80 shrink-0">
                            Open Artist
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              )}

              {ytmFilter === "albums" && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-white">Albums</h2>
                  <div className="liquid-glass rounded-[24px] p-2.5 space-y-1">
                    {results.albums.length === 0 ? (
                      <div className="p-8 text-center text-sm text-white/55">
                        No albums matched &ldquo;{trimmed}&rdquo;.
                      </div>
                    ) : (
                      results.albums.map((album, idx) => (
                        <div
                          key={`f-alb-${idx}-${album.browseId}`}
                          role="button"
                          tabIndex={0}
                          onPointerEnter={() =>
                            prefetchCollection("album", album.browseId)
                          }
                          onClick={() => onOpenAlbum(album)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onOpenAlbum(album);
                            }
                          }}
                          className="flex items-center justify-between gap-4 px-3 py-2.5 rounded-2xl hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <ArtworkImage
                              src={album.thumbnail}
                              alt={album.title}
                              className="w-12 h-12 shrink-0"
                              roundedClass="rounded-xl"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {album.title}
                              </div>
                              <div className="text-xs text-white/55 truncate flex items-center gap-1">
                                <span>Album ·</span>
                                <ArtistLinks
                                  artistName={album.artist}
                                  thumbnail={album.thumbnail}
                                />
                                {album.year ? <span>· {album.year}</span> : null}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickPlayCollection(
                                "album",
                                album.browseId,
                                () => onOpenAlbum(album)
                              );
                            }}
                            aria-label={`Play ${album.title}`}
                            className="liquid-glass-pill p-2.5 rounded-full text-white cursor-pointer shrink-0"
                          >
                            <Play className="w-4 h-4 fill-white ml-0.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              )}

              {ytmFilter === "playlists" && (
                <section className="space-y-3">
                  <h2 className="text-xl font-bold text-white">
                    Featured playlists
                  </h2>
                  <div className="liquid-glass rounded-[24px] p-2.5 space-y-1">
                    {results.playlists.length === 0 ? (
                      <div className="p-8 text-center text-sm text-white/55">
                        No playlists matched &ldquo;{trimmed}&rdquo;.
                      </div>
                    ) : (
                      results.playlists.map((pl, idx) => (
                        <div
                          key={`f-pl-${idx}-${pl.playlistId}`}
                          role="button"
                          tabIndex={0}
                          onPointerEnter={() =>
                            prefetchCollection("playlist", pl.playlistId)
                          }
                          onClick={() => onOpenPlaylist(pl)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              onOpenPlaylist(pl);
                            }
                          }}
                          className="flex items-center justify-between gap-4 px-3 py-2.5 rounded-2xl hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <ArtworkImage
                              src={pl.thumbnail}
                              alt={pl.title}
                              className="w-12 h-12 shrink-0"
                              roundedClass="rounded-xl"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-white truncate">
                                {pl.title}
                              </div>
                              <div className="text-xs text-white/55 truncate">
                                {pl.author || "YouTube Music Playlist"}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleQuickPlayCollection(
                                "playlist",
                                pl.playlistId,
                                () => onOpenPlaylist(pl)
                              );
                            }}
                            aria-label={`Play ${pl.title}`}
                            className="liquid-glass-pill p-2.5 rounded-full text-white cursor-pointer shrink-0"
                          >
                            <Play className="w-4 h-4 fill-white ml-0.5" />
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </section>
              )}
            </div>
          )}
        </>
      )}

      {/* =========================================================
          SCOPE 2: LIBRARY SEARCH
          ========================================================= */}
      {scope === "library" && (
        <div className="space-y-8">
          {libraryMatches.songs.length === 0 &&
          libraryMatches.localPls.length === 0 &&
          libraryMatches.cloudPls.length === 0 &&
          libraryMatches.albums.length === 0 &&
          libraryMatches.artists.length === 0 ? (
            <div className="liquid-glass rounded-[28px] p-10 text-center space-y-2">
              <Library className="w-9 h-9 text-white/45 mx-auto" />
              <h2 className="text-lg font-semibold text-white">
                {trimmed
                  ? `No matches in your Library for “${trimmed}”`
                  : "Search your Library"}
              </h2>
              <p className="text-sm text-white/55">
                Liked songs, synced YouTube Music playlists, albums &amp;
                subscribed artists appear here.
              </p>
            </div>
          ) : (
            <>
              {(libFilter === "all" || libFilter === "songs") &&
                libraryMatches.songs.length > 0 && (
                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <Music2 className="w-4 h-4 text-white/60" />
                      <h2 className="text-xl font-bold text-white">
                        Songs from your library
                      </h2>
                    </div>
                    <div className="liquid-glass rounded-[24px] p-2 space-y-0.5">
                      {libraryMatches.songs.slice(0, 20).map((song, idx) => (
                        <TrackRow
                          key={`lib-s-${idx}-${song.videoId}`}
                          track={song}
                          index={idx}
                          queueContext={libraryMatches.songs}
                          onStartRadio={onStartRadio}
                          compact
                        />
                      ))}
                    </div>
                  </section>
                )}

              {(libFilter === "all" || libFilter === "playlists") &&
                (libraryMatches.localPls.length > 0 ||
                  libraryMatches.cloudPls.length > 0) && (
                  <section className="space-y-3">
                    <div className="flex items-center gap-2">
                      <ListMusic className="w-4 h-4 text-white/60" />
                      <h2 className="text-xl font-bold text-white">Playlists</h2>
                    </div>
                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                      {libraryMatches.localPls.map((pl) => (
                        <GlassCard
                          key={`lib-lpl-${pl.id}`}
                          onClick={() => onOpenLibraryPlaylist?.(pl.id)}
                          className="w-[168px] shrink-0 p-3 cursor-pointer"
                        >
                          {pl.tracks[0]?.thumbnail ? (
                            <ArtworkImage
                              src={pl.tracks[0].thumbnail}
                              alt={pl.name}
                              className="w-full aspect-square mb-2.5"
                              roundedClass="rounded-[16px]"
                            />
                          ) : (
                            <div className="w-full aspect-square rounded-[16px] bg-white/10 border border-white/15 flex items-center justify-center mb-2.5">
                              <ListMusic className="w-8 h-8 text-white/60" />
                            </div>
                          )}
                          <div className="text-sm font-semibold text-white truncate">
                            {pl.name}
                          </div>
                          <div className="text-xs text-white/55 truncate mt-0.5">
                            {pl.tracks.length} songs
                          </div>
                        </GlassCard>
                      ))}

                      {libraryMatches.cloudPls.map((pl) => (
                        <GlassCard
                          key={`lib-cpl-${pl.playlistId}`}
                          onPointerEnter={() =>
                            prefetchCollection("synced-playlist", pl.playlistId)
                          }
                          onClick={() =>
                            onOpenSyncedPlaylist
                              ? onOpenSyncedPlaylist(pl)
                              : onOpenPlaylist(pl)
                          }
                          className="w-[168px] shrink-0 p-3 cursor-pointer"
                        >
                          <ArtworkImage
                            src={pl.thumbnail}
                            alt={pl.title}
                            className="w-full aspect-square mb-2.5"
                            roundedClass="rounded-[16px]"
                          />
                          <div className="text-sm font-semibold text-white truncate">
                            {pl.title}
                          </div>
                          <div className="text-xs text-white/55 truncate mt-0.5">
                            {typeof pl.trackCount === "number"
                              ? `${pl.trackCount} songs`
                              : pl.author || "Synced Playlist"}
                          </div>
                        </GlassCard>
                      ))}
                    </div>
                  </section>
                )}

              {(libFilter === "all" || libFilter === "albums") &&
                libraryMatches.albums.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-xl font-bold text-white">Albums</h2>
                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                      {libraryMatches.albums.map((album) => (
                        <GlassCard
                          key={`lib-alb-${album.browseId}`}
                          onPointerEnter={() =>
                            prefetchCollection("album", album.browseId)
                          }
                          onClick={() => onOpenAlbum(album)}
                          className="w-[168px] shrink-0 p-3 cursor-pointer"
                        >
                          <ArtworkImage
                            src={album.thumbnail}
                            alt={album.title}
                            className="w-full aspect-square mb-2.5"
                            roundedClass="rounded-[16px]"
                          />
                          <div className="text-sm font-semibold text-white truncate">
                            {album.title}
                          </div>
                          <div className="text-xs text-white/55 truncate mt-0.5">
                            <ArtistLinks
                              artistName={album.artist}
                              thumbnail={album.thumbnail}
                            />
                          </div>
                        </GlassCard>
                      ))}
                    </div>
                  </section>
                )}

              {(libFilter === "all" || libFilter === "artists") &&
                libraryMatches.artists.length > 0 && (
                  <section className="space-y-3">
                    <h2 className="text-xl font-bold text-white">Artists</h2>
                    <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2">
                      {libraryMatches.artists.map((artist) => (
                        <GlassCard
                          key={`lib-art-${artist.browseId}`}
                          onPointerEnter={() =>
                            prefetchCollection("artist", artist.browseId)
                          }
                          onClick={() => onOpenArtist(artist)}
                          className="w-[152px] shrink-0 p-3.5 text-center cursor-pointer"
                        >
                          <ArtworkImage
                            src={artist.thumbnail}
                            alt={artist.name}
                            className="w-28 h-28 mx-auto mb-2.5 border border-white/20"
                            roundedClass="rounded-full"
                          />
                          <div className="text-sm font-semibold text-white truncate">
                            {artist.name}
                          </div>
                          <div className="text-[11px] text-white/50 mt-0.5">
                            Subscribed Artist
                          </div>
                        </GlassCard>
                      ))}
                    </div>
                  </section>
                )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
