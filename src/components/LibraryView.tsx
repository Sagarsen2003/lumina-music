"use client";

import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Disc,
  HardDrive,
  Heart,
  History,
  ListMusic,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Shuffle,
  Trash2,
  Users,
} from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
  UserPlaylist,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";
import { useLiveHistory } from "@/lib/live-history";
import { ArtworkImage, GlassButton, GlassCard } from "@/components/ui/LiquidGlass";
import { TrackRow } from "@/components/TrackRow";
import { VirtualizedTrackList } from "@/components/VirtualizedTrackList";

interface LibraryViewProps {
  selectedPlaylistId: string | null;
  onSelectPlaylist: (playlistId: string | null) => void;
  onStartRadio: (track: Track) => void;
  onOpenSyncedPlaylist?: (playlist: PlaylistSummary) => void;
  onOpenArtist?: (artist: ArtistSummary) => void;
  onOpenAlbum?: (album: AlbumSummary) => void;
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function LibraryView({
  selectedPlaylistId,
  onSelectPlaylist,
  onStartRadio,
  onOpenSyncedPlaylist,
  onOpenArtist,
  onOpenAlbum,
}: LibraryViewProps) {
  const { playQueue } = useAudio();
  const {
    likedSongs,
    playlists,
    recentlyPlayed,
    mergedRecentlyPlayed,
    syncedPlaylists,
    personalMixes,
    savedAlbums,
    subscribedArtists,
    isAuthenticated,
    isSyncing,
    ytmConnected,
    refreshSync,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    removeFromPlaylist,
    reorderPlaylistTrack,
  } = useLibrary();
  const { liveTracks } = useLiveHistory();
  const { offlineTracks, totalOfflineBytes, removeOfflineTrack } =
    useOffline();

  const combinedRecents = React.useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const track of [
      ...liveTracks,
      ...mergedRecentlyPlayed,
      ...recentlyPlayed,
    ]) {
      if (!track?.videoId || seen.has(track.videoId)) continue;
      seen.add(track.videoId);
      out.push(track);
      if (out.length >= 25) break;
    }
    return out;
  }, [liveTracks, mergedRecentlyPlayed, recentlyPlayed]);

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const handleCreatePlaylist = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    const created = createPlaylist(newName, newDesc);
    setNewName("");
    setNewDesc("");
    setShowCreate(false);
    onSelectPlaylist(created.id);
  };

  // Detail view for Offline Downloads (IndexedDB)
  if (selectedPlaylistId === "offline") {
    return (
      <div className="space-y-6">
        <button
          onClick={() => onSelectPlaylist(null)}
          className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-white cursor-pointer"
        >
          ← All Library
        </button>

        <div className="liquid-glass-elevated specular-shine rounded-[32px] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[26px] bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 flex items-center justify-center shadow-[0_24px_55px_-12px_rgba(16,185,129,0.55)] border border-white/30 shrink-0">
            <HardDrive className="w-16 h-16 text-white" />
          </div>
          <div className="w-full sm:w-auto sm:flex-1 min-w-0 space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
              IndexedDB Offline Cache
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-white">
              Offline Downloads
            </h1>
            <p className="text-sm text-white/65">
              {offlineTracks.length} cached tracks · {formatBytes(totalOfflineBytes)} on device
            </p>
            <div className="flex items-center gap-3 pt-1">
              <GlassButton
                variant="accent"
                disabled={offlineTracks.length === 0}
                onClick={() => playQueue(offlineTracks, 0)}
                className="px-5 py-2.5 rounded-full text-sm font-semibold gap-2"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>Play Offline</span>
              </GlassButton>
              <GlassButton
                variant="pill"
                disabled={offlineTracks.length === 0}
                onClick={() =>
                  playQueue(
                    offlineTracks,
                    Math.floor(Math.random() * offlineTracks.length)
                  )
                }
                className="px-5 py-2.5 rounded-full text-sm font-medium text-white gap-2"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </GlassButton>
            </div>
          </div>
        </div>

        <div className="liquid-glass rounded-[28px] p-3">
          {offlineTracks.length === 0 ? (
            <div className="py-12 text-center text-sm text-white/55">
              Tap the Download icon on any song or the bottom player bar to cache
              audio offline in IndexedDB.
            </div>
          ) : (
            <VirtualizedTrackList
              tracks={offlineTracks}
              onStartRadio={onStartRadio}
              renderRightSlot={(track) => (
                <button
                  onClick={() => void removeOfflineTrack(track.videoId)}
                  title="Remove offline download"
                  className="p-1 rounded-full text-white/40 hover:text-rose-300 cursor-pointer mr-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            />
          )}
        </div>
      </div>
    );
  }

  // Detail view for Liked Songs
  if (selectedPlaylistId === "liked") {
    return (
      <div className="space-y-6">
        <button
          onClick={() => onSelectPlaylist(null)}
          className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-white cursor-pointer"
        >
          ← All Library
        </button>

        <div className="liquid-glass-elevated specular-shine rounded-[32px] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[26px] bg-gradient-to-br from-rose-500 via-pink-500 to-fuchsia-600 flex items-center justify-center shadow-[0_24px_55px_-12px_rgba(244,63,94,0.65)] border border-white/30 shrink-0">
            <Heart className="w-16 h-16 text-white fill-white" />
          </div>
          <div className="w-full sm:w-auto sm:flex-1 min-w-0 space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
              Collection
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-white truncate">
              Liked Songs
            </h1>
            <p className="text-sm text-white/65">
              {likedSongs.length} {likedSongs.length === 1 ? "track" : "tracks"} saved
            </p>
            <div className="flex items-center gap-3 pt-1">
              <GlassButton
                variant="accent"
                disabled={likedSongs.length === 0}
                onClick={() => playQueue(likedSongs, 0)}
                className="px-5 py-2.5 rounded-full text-sm font-semibold gap-2"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>Play All</span>
              </GlassButton>
              <GlassButton
                variant="pill"
                disabled={likedSongs.length === 0}
                onClick={() =>
                  playQueue(
                    likedSongs,
                    Math.floor(Math.random() * likedSongs.length)
                  )
                }
                className="px-5 py-2.5 rounded-full text-sm font-medium text-white gap-2"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </GlassButton>
            </div>
          </div>
        </div>

        <div className="liquid-glass rounded-[28px] p-3">
          {likedSongs.length === 0 ? (
            <div className="py-12 text-center text-sm text-white/55">
              Tap the heart icon on any song to save it here.
            </div>
          ) : (
            <VirtualizedTrackList
              tracks={likedSongs}
              onStartRadio={onStartRadio}
            />
          )}
        </div>
      </div>
    );
  }

  // Detail view for a Custom Playlist
  const activePlaylist: UserPlaylist | undefined = selectedPlaylistId
    ? playlists.find((p) => p.id === selectedPlaylistId)
    : undefined;

  if (activePlaylist) {
    const isEditing = editingId === activePlaylist.id;
    return (
      <div className="space-y-6">
        <button
          onClick={() => onSelectPlaylist(null)}
          className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-white cursor-pointer"
        >
          ← All Library
        </button>

        <div className="liquid-glass-elevated specular-shine rounded-[32px] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          {activePlaylist.tracks[0]?.thumbnail ? (
            <ArtworkImage
              src={activePlaylist.tracks[0].thumbnail}
              alt={activePlaylist.name}
              className="w-36 h-36 sm:w-44 sm:h-44 shrink-0 shadow-2xl border border-white/25"
              roundedClass="rounded-[24px]"
            />
          ) : (
            <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[24px] bg-white/10 border border-white/20 flex items-center justify-center shrink-0">
              <ListMusic className="w-14 h-14 text-white/45" />
            </div>
          )}

          <div className="w-full sm:w-auto flex-1 min-w-0 space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/55">
              Custom Playlist
            </span>

            {isEditing ? (
              <div className="flex items-center gap-2 max-w-full">
                <input
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      renamePlaylist(activePlaylist.id, editName);
                      setEditingId(null);
                    }
                  }}
                  aria-label="Edit playlist name"
                  className="min-w-0 flex-1 max-w-xs bg-white/10 border border-white/25 rounded-xl px-3 py-1.5 text-lg sm:text-xl font-bold text-white focus:outline-none"
                />
                <GlassButton
                  variant="accent"
                  aria-label="Confirm playlist name"
                  title="Confirm playlist name"
                  onClick={() => {
                    renamePlaylist(activePlaylist.id, editName);
                    setEditingId(null);
                  }}
                  className="px-3 py-2 rounded-xl text-xs font-semibold"
                >
                  <Check className="w-4 h-4" />
                </GlassButton>
              </div>
            ) : (
              <h1 className="text-3xl sm:text-4xl font-bold text-white truncate">
                {activePlaylist.name}
              </h1>
            )}

            <p className="text-sm text-white/65">
              {activePlaylist.description || "Saved locally in your browser"} ·{" "}
              {activePlaylist.tracks.length} songs
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <GlassButton
                variant="accent"
                disabled={activePlaylist.tracks.length === 0}
                onClick={() => playQueue(activePlaylist.tracks, 0)}
                className="px-5 py-2.5 rounded-full text-sm font-semibold gap-2"
              >
                <Play className="w-4 h-4 fill-black" />
                <span>Play</span>
              </GlassButton>

              <GlassButton
                variant="pill"
                onClick={() => {
                  setEditName(activePlaylist.name);
                  setEditingId(activePlaylist.id);
                }}
                className="px-4 py-2.5 rounded-full text-xs font-medium text-white gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Rename</span>
              </GlassButton>

              <GlassButton
                variant="pill"
                onClick={() => {
                  deletePlaylist(activePlaylist.id);
                  onSelectPlaylist(null);
                }}
                className="px-4 py-2.5 rounded-full text-xs font-medium text-rose-300 gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </GlassButton>
            </div>
          </div>
        </div>

        <div className="liquid-glass rounded-[28px] p-3">
          {activePlaylist.tracks.length === 0 ? (
            <div className="py-12 text-center text-sm text-white/55">
              Use the + button on any song row to add tracks to this playlist.
            </div>
          ) : (
            <VirtualizedTrackList
              tracks={activePlaylist.tracks}
              onStartRadio={onStartRadio}
              renderRightSlot={(track, idx) => (
                <div className="flex items-center gap-0 sm:gap-0.5 sm:mr-1">
                  <button
                    onClick={() =>
                      reorderPlaylistTrack(activePlaylist.id, idx, idx - 1)
                    }
                    disabled={idx === 0}
                    title="Move up"
                    className="p-0.5 sm:p-1 rounded-full text-white/45 hover:text-white disabled:opacity-20 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      reorderPlaylistTrack(activePlaylist.id, idx, idx + 1)
                    }
                    disabled={idx === activePlaylist.tracks.length - 1}
                    title="Move down"
                    className="p-0.5 sm:p-1 rounded-full text-white/45 hover:text-white disabled:opacity-20 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      removeFromPlaylist(activePlaylist.id, track.videoId)
                    }
                    title="Remove from playlist"
                    className="p-0.5 sm:p-1 rounded-full text-white/50 hover:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            />
          )}
        </div>
      </div>
    );
  }

  // Library Overview
  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-white">
            Library &amp; Downloads
          </h1>
          <p className="text-sm text-white/55 mt-1">
            Liked Songs, Local Playlists &amp; Recently Played
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(isAuthenticated || ytmConnected) && (
            <GlassButton
              variant="pill"
              disabled={isSyncing}
              onClick={() => void refreshSync()}
              className="px-4 py-2 rounded-full text-xs font-medium text-white gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span>{isSyncing ? "Syncing…" : "Sync Google Library"}</span>
            </GlassButton>
          )}
          <GlassButton
            variant="accent"
            onClick={() => setShowCreate((v) => !v)}
            className="px-4 py-2 rounded-full text-xs font-semibold gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Playlist</span>
          </GlassButton>
        </div>
      </div>

      {showCreate && (
        <form
          onSubmit={handleCreatePlaylist}
          className="liquid-glass-elevated rounded-[26px] p-5 space-y-3 max-w-lg tab-fade-in"
        >
          <div className="text-sm font-semibold text-white">
            Create Local Playlist
          </div>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Playlist name (e.g. Midnight Synth)"
            className="w-full rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-white/40"
          />
          <input
            type="text"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Optional description"
            className="w-full rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-sm text-white placeholder:text-white/40 focus:outline-none focus:border-white/40"
          />
          <div className="flex items-center gap-2">
            <GlassButton
              variant="accent"
              type="submit"
              className="px-4 py-2 rounded-full text-xs font-semibold"
            >
              Create
            </GlassButton>
            <GlassButton
              variant="ghost"
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-full text-xs text-white/70"
            >
              Cancel
            </GlassButton>
          </div>
        </form>
      )}

      {/* Playlists & Offline Smart Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        <GlassCard
          role="button"
          tabIndex={0}
          onClick={() => onSelectPlaylist("liked")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelectPlaylist("liked");
            }
          }}
          className="p-4 cursor-pointer flex flex-col justify-between gap-4"
        >
          <div className="aspect-square rounded-[18px] bg-gradient-to-br from-rose-500 via-pink-500 to-fuchsia-600 flex items-center justify-center shadow-xl">
            <Heart className="w-12 h-12 text-white fill-white" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">Liked Songs</div>
            <div className="text-xs text-white/55 mt-0.5">
              {likedSongs.length} {likedSongs.length === 1 ? "song" : "songs"}
            </div>
          </div>
        </GlassCard>

        <GlassCard
          role="button"
          tabIndex={0}
          onClick={() => onSelectPlaylist("offline")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onSelectPlaylist("offline");
            }
          }}
          className="p-4 cursor-pointer flex flex-col justify-between gap-4"
        >
          <div className="aspect-square rounded-[18px] bg-gradient-to-br from-emerald-500 via-teal-500 to-cyan-600 flex items-center justify-center shadow-xl">
            <HardDrive className="w-12 h-12 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">
              Offline Downloads
            </div>
            <div className="text-xs text-white/55 mt-0.5">
              {offlineTracks.length} cached · {formatBytes(totalOfflineBytes)}
            </div>
          </div>
        </GlassCard>

        {playlists.map((pl) => (
          <GlassCard
            key={pl.id}
            onClick={() => onSelectPlaylist(pl.id)}
            className="p-4 cursor-pointer flex flex-col justify-between gap-4"
          >
            {pl.tracks[0]?.thumbnail ? (
              <ArtworkImage
                src={pl.tracks[0].thumbnail}
                alt={pl.name}
                className="w-full aspect-square shadow-xl"
                roundedClass="rounded-[18px]"
              />
            ) : (
              <div className="aspect-square rounded-[18px] bg-white/8 border border-white/15 flex items-center justify-center">
                <ListMusic className="w-11 h-11 text-white/40" />
              </div>
            )}
            <div>
              <div className="text-sm font-semibold text-white truncate">
                {pl.name}
              </div>
              <div className="text-xs text-white/55 mt-0.5">
                {pl.tracks.length} {pl.tracks.length === 1 ? "song" : "songs"}
              </div>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Synced YouTube Music Playlists & Mixes */}
      {(syncedPlaylists.length > 0 || personalMixes.length > 0) && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-lg font-bold text-white">
              <ListMusic className="w-4.5 h-4.5 text-rose-400" />
              <h2>YouTube Music Playlists</h2>
            </div>
            <span className="text-xs text-white/50">
              {syncedPlaylists.length + personalMixes.length} synced
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {[...syncedPlaylists, ...personalMixes].map((pl) => (
              <GlassCard
                key={`ytm-pl-${pl.playlistId}`}
                onClick={() => onOpenSyncedPlaylist?.(pl)}
                className="group p-4 cursor-pointer flex flex-col justify-between gap-3"
              >
                {pl.thumbnail ? (
                  <ArtworkImage
                    src={pl.thumbnail}
                    alt={pl.title}
                    className="w-full aspect-square shadow-xl"
                    roundedClass="rounded-[18px]"
                  />
                ) : (
                  <div className="aspect-square rounded-[18px] bg-white/8 border border-white/15 flex items-center justify-center">
                    <ListMusic className="w-11 h-11 text-white/40" />
                  </div>
                )}
                <div>
                  <div className="text-sm font-semibold text-white truncate">
                    {pl.title}
                  </div>
                  <div className="text-xs text-white/55 truncate mt-0.5">
                    {typeof pl.trackCount === "number"
                      ? `${pl.trackCount} songs`
                      : pl.author || "YouTube Music"}
                  </div>
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Subscribed Artists from Google Account */}
      {subscribedArtists.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-lg font-bold text-white">
              <Users className="w-4.5 h-4.5 text-sky-300" />
              <h2>Subscribed Artists</h2>
            </div>
            <span className="text-xs text-white/50">
              {subscribedArtists.length} channels
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
            {subscribedArtists.map((artist) => (
              <GlassCard
                key={`sub-artist-${artist.browseId}`}
                onClick={() => onOpenArtist?.(artist)}
                className="p-3.5 cursor-pointer text-center space-y-2.5"
              >
                <ArtworkImage
                  src={artist.thumbnail}
                  alt={artist.name}
                  className="w-full aspect-square border border-white/20 shadow-lg"
                  roundedClass="rounded-full"
                />
                <div className="text-xs font-semibold text-white truncate">
                  {artist.name}
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Saved Albums */}
      {savedAlbums.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-lg font-bold text-white">
            <Disc className="w-4.5 h-4.5 text-amber-300" />
            <h2>Saved Albums</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {savedAlbums.map((album) => (
              <GlassCard
                key={`saved-alb-${album.browseId}`}
                onClick={() => onOpenAlbum?.(album)}
                className="p-4 cursor-pointer flex flex-col justify-between gap-3"
              >
                <ArtworkImage
                  src={album.thumbnail}
                  alt={album.title}
                  className="w-full aspect-square shadow-xl"
                  roundedClass="rounded-[18px]"
                />
                <div>
                  <div className="text-sm font-semibold text-white truncate">
                    {album.title}
                  </div>
                  <div className="text-xs text-white/55 truncate mt-0.5">
                    {album.artist}
                  </div>
                </div>
              </GlassCard>
            ))}
          </div>
        </section>
      )}

      {/* Recently Played */}
      {combinedRecents.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-lg font-bold text-white">
              <History className="w-4.5 h-4.5 text-white/70" />
              <h2>Recently Played</h2>
            </div>
            {ytmConnected || isAuthenticated ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-400/15 border border-emerald-400/30 text-[11px] font-medium text-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                Synced with YouTube Music
              </span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  window.dispatchEvent(new Event("trigger-google-oauth"))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/30 text-[11px] font-medium text-amber-200 transition-colors cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                Sign in with Google to sync →
              </button>
            )}
          </div>
          <div className="liquid-glass rounded-[26px] p-2.5">
            {combinedRecents.slice(0, 12).map((track, idx) => (
              <TrackRow
                key={`${track.videoId}-${idx}`}
                track={track}
                index={idx}
                queueContext={combinedRecents}
                onStartRadio={onStartRadio}
                compact
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
