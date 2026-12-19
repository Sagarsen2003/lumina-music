"use client";

import { isNativeTrack } from "@/lib/collection";

import { REVEAL_EASE } from "@/lib/motion";
import { collection, formatTime } from "@/lib/collection";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import React, { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  HardDrive,
  Heart,
  History,
  ListMusic,
  Pencil,
  Play,
  Plus,
  Shuffle,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import type {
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
  audioOnly: boolean;
  selectedPlaylistId: string | null;
  onSelectPlaylist: (playlistId: string | null) => void;
  onStartRadio: (track: Track) => void;
}

function subscribeNetwork(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}

function formatBytes(bytes: number): string {
  if (!bytes) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export function LibraryView({
  audioOnly,
  selectedPlaylistId,
  onSelectPlaylist,
  onStartRadio,
}: LibraryViewProps) {
  const { playQueue, setEqOpen, isShuffled, toggleShuffle } = useAudio();
  const {
    likedSongs: allLikes,
    playlists: allPlaylists,
    recentlyPlayed,
    scopeKey,
    clearRecentlyPlayed,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    removeFromPlaylist,
    reorderPlaylistTrack,
  } = useLibrary();
  const include = (track: Track) => !audioOnly || isNativeTrack(track.videoId);
  const likedSongs = allLikes.filter(include);
  const playlists = allPlaylists.map(pl => ({...pl, tracks: pl.tracks.filter(include)}));
  const { liveTracks } = useLiveHistory(scopeKey);
  const { offlineTracks, totalOfflineBytes, importFiles } =
    useOffline();

  const combinedRecents = React.useMemo(() => {
    const seen = new Set<string>();
    const out: Track[] = [];
    for (const track of [
      ...liveTracks,
      ...recentlyPlayed,
    ]) {
      if (!track?.videoId || seen.has(track.videoId) || (audioOnly && !isNativeTrack(track.videoId))) continue;
      seen.add(track.videoId);
      out.push(track);
      if (out.length >= 25) break;
    }
    return out;
  }, [liveTracks, recentlyPlayed, audioOnly]);

  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const reduced = useReducedMotion();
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

  const online = React.useSyncExternalStore(subscribeNetwork, () => navigator.onLine, () => true);
  const [importing, setImporting] = useState(false);
  const filePicker = React.useRef<HTMLInputElement>(null);

  if (selectedPlaylistId === "offline") {
    const firstTrack = collection[0];
    const length = collection.reduce((seconds, song) => seconds + (song.durationSeconds ?? 0), 0);
    function playOriginals(shuffle: boolean) {
      if (isShuffled !== shuffle) toggleShuffle();
      playQueue(collection, shuffle ? Math.floor(Math.random() * collection.length) : 0);
    }

    return (
      <div className="downloads space-y-6">
        <header className="flex flex-wrap gap-3 justify-between items-center">
          <div>
            <button className="flex items-center text-sm font-semibold text-[var(--accent)]" onClick={() => onSelectPlaylist(null)}>
              <ChevronLeft size={16} /> Library
            </button>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">Downloads</h1>
          </div>
          <button className="download-action" onClick={() => filePicker.current?.click()} disabled={importing}>
            <Plus size={17} />{importing ? "Importing…" : "Import audio"}
          </button>
          <input
            ref={filePicker}
            aria-label="Select audio files"
            className="hidden"
            type="file"
            multiple
            accept="audio/*"
            onChange={async e => {
              const files = Array.from(e.currentTarget.files ?? []);
              e.currentTarget.value = "";
              setImporting(true);
              try { await importFiles(files); }
              finally { setImporting(false); }
            }}
          />
        </header>

        {online ? (
          <section aria-labelledby="originals-title">
            <div className="originals">
              <ArtworkImage src={firstTrack.thumbnail} alt="" className="originals-backdrop" />
              <div className="originals-art" aria-hidden="true">
                {collection.map(track => (
                  <ArtworkImage key={track.videoId} src={track.thumbnail} alt="" className="absolute inset-0 w-full h-full shadow-xl" />
                ))}
              </div>
              <div className="min-w-0">
                <h2 id="originals-title">Lumina Originals</h2>
                <p>Instrumental · {collection.length} songs · {formatTime(length)}</p>
                <div className="originals-controls">
                  <button className="download-action" onClick={() => playOriginals(false)}>
                    <Play size={15} fill="currentColor" /> Play all
                  </button>
                  <button className="download-action" onClick={() => playOriginals(true)}>
                    <Shuffle size={16} /> Shuffle
                  </button>
                  <button className="download-action" aria-label="Audio effects" title="Audio effects" onClick={() => setEqOpen(true)}>
                    <SlidersHorizontal size={17} /><span className="hidden sm:inline">Audio effects</span>
                  </button>
                </div>
              </div>
            </div>
            <div className="originals-list mt-3">
              <VirtualizedTrackList tracks={collection} />
            </div>
          </section>
        ) : (
          <div className="flex flex-wrap items-center gap-3 justify-between">
            <p role="status" className="text-sm text-secondary">You’re offline. Play saved tracks or import audio.</p>
            <button className="download-action" onClick={() => setEqOpen(true)}>
              <SlidersHorizontal size={16} /> Audio effects
            </button>
          </div>
        )}

        <section>
          <div className="flex items-center justify-between mb-3 gap-2">
            <div>
              <h2 className="text-xl font-bold text-ink">On this device</h2>
              <p className="text-xs text-muted mt-1" role="status">
                {offlineTracks.length ? offlineTracks.length + (offlineTracks.length === 1 ? " track" : " tracks") + " · " + formatBytes(totalOfflineBytes) : "Your downloads and imports will appear here."}
              </p>
            </div>
            {offlineTracks.length > 0 && (
              <GlassButton onClick={() => playQueue(offlineTracks, 0)} className="rounded-full text-sm text-ink font-medium px-4 py-2 gap-2">
                <Play size={14} fill="currentColor" /> Play offline
              </GlassButton>
            )}
          </div>
          {offlineTracks.length > 0 && (
            <div className="liquid-glass rounded-3xl p-1.5">
              <VirtualizedTrackList tracks={offlineTracks} />
            </div>
          )}
        </section>
        <p className="text-xs text-muted leading-relaxed">
          Import up to 100 MB per file. Clearing browser data removes saved music. Audius and YouTube tracks require an internet connection.
        </p>
      </div>
    );
  }

  // Detail view for Liked Songs
  if (selectedPlaylistId === "liked") {
    return (
      <div className="space-y-6">
        <button
          onClick={() => onSelectPlaylist(null)}
          className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-ink cursor-pointer"
        >
          ← All Library
        </button>

        <div className="liquid-glass-elevated specular-shine rounded-[32px] p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-end gap-6">
          <div className="w-36 h-36 sm:w-44 sm:h-44 rounded-[26px] bg-gradient-to-br from-rose-500 via-pink-500 to-fuchsia-600 flex items-center justify-center shadow-[0_24px_55px_-12px_rgba(244,63,94,0.65)] border border-white/30 shrink-0">
            <Heart className="w-16 h-16 text-white fill-white" />
          </div>
          <div className="w-full sm:w-auto sm:flex-1 min-w-0 space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
              Collection
            </span>
            <h1 className="text-3xl sm:text-4xl font-bold text-ink truncate">
              Liked Songs
            </h1>
            <p className="text-sm text-secondary">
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
                className="px-5 py-2.5 rounded-full text-sm font-medium text-ink gap-2"
              >
                <Shuffle className="w-4 h-4" />
                <span>Shuffle</span>
              </GlassButton>
            </div>
          </div>
        </div>

        <div className="liquid-glass rounded-[28px] p-3">
          {likedSongs.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">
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
    const original = allPlaylists.find(p => p.id === activePlaylist.id)!;
    const position = (i: number) => original.tracks.indexOf(activePlaylist.tracks[i]);
    const isEditing = editingId === activePlaylist.id;
    return (
      <div className="space-y-6">
        <button
          onClick={() => onSelectPlaylist(null)}
          className="liquid-glass-pill px-4 py-1.5 rounded-full text-xs font-medium text-ink cursor-pointer"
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
              <ListMusic className="w-14 h-14 text-muted" />
            </div>
          )}

          <div className="w-full sm:w-auto flex-1 min-w-0 space-y-3">
            <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted">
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
                  className="min-w-0 flex-1 max-w-xs bg-white/10 border border-white/25 rounded-xl px-3 py-1.5 text-lg sm:text-xl font-bold text-ink focus:outline-none"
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
              <h1 className="text-3xl sm:text-4xl font-bold text-ink truncate">
                {activePlaylist.name}
              </h1>
            )}

            <p className="text-sm text-secondary">
              {activePlaylist.description || "Your playlist"} ·{" "}
              {activePlaylist.tracks.length} songs
            </p>

            {original.tracks.length > activePlaylist.tracks.length && (
              <p className="text-sm text-secondary">Switch to YouTube to see all tracks in this playlist.</p>
            )}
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
                className="px-4 py-2.5 rounded-full text-xs font-medium text-ink gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" />
                <span>Rename</span>
              </GlassButton>

              <GlassButton
                variant="pill"
                onClick={() => {
                  if (original.tracks.length !== activePlaylist.tracks.length && !window.confirm("Delete the entire playlist, including hidden YouTube songs?")) return;
                  deletePlaylist(activePlaylist.id);
                  onSelectPlaylist(null);
                }}
                className="px-4 py-2.5 rounded-full text-xs font-medium text-rose-800 gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </GlassButton>
            </div>
          </div>
        </div>

        <div className="liquid-glass rounded-[28px] p-3">
          {activePlaylist.tracks.length === 0 ? (
            <div className="py-12 text-center text-sm text-muted">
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
                      reorderPlaylistTrack(activePlaylist.id, position(idx), position(idx - 1))
                    }
                    disabled={idx === 0}
                    title="Move up"
                    className="p-0.5 sm:p-1 rounded-full text-muted hover:text-ink disabled:opacity-20 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      reorderPlaylistTrack(activePlaylist.id, position(idx), position(idx + 1))
                    }
                    disabled={idx === activePlaylist.tracks.length - 1}
                    title="Move down"
                    className="p-0.5 sm:p-1 rounded-full text-muted hover:text-ink disabled:opacity-20 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() =>
                      removeFromPlaylist(activePlaylist.id, track.videoId)
                    }
                    title="Remove from playlist"
                    className="p-0.5 sm:p-1 rounded-full text-muted hover:text-rose-800 cursor-pointer"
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
          <h1 className="text-3xl sm:text-[38px] font-bold tracking-tight text-ink">
            Library &amp; Downloads
          </h1>
          <p className="text-sm text-muted mt-1">
            Liked Songs, Playlists &amp; Recently Played
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

      <AnimatePresence>
        {showCreate && (
          <motion.form
            initial={{ opacity: 0, height: reduced ? "auto" : 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: reduced ? "auto" : 0 }}
            transition={{ duration: reduced ? .1 : .32, ease: REVEAL_EASE }}
            className="overflow-hidden max-w-lg mb-0!"
            onSubmit={handleCreatePlaylist}
          >
            <div className="liquid-glass-elevated rounded-[26px] p-5 space-y-3 mb-8">
              <div className="text-sm font-semibold text-ink">
                Create Playlist
              </div>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Playlist name (e.g. Midnight Synth)"
                className="w-full rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-sm text-ink placeholder:text-secondary focus:outline-none focus:border-white/40"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Optional description"
                className="w-full rounded-xl bg-white/10 border border-white/20 px-3.5 py-2 text-sm text-ink placeholder:text-secondary focus:outline-none focus:border-white/40"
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
                  className="px-4 py-2 rounded-full text-xs text-secondary"
                >
                  Cancel
                </GlassButton>
              </div>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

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
            <div className="text-sm font-semibold text-ink">Liked Songs</div>
            <div className="text-xs text-muted mt-0.5">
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
            <div className="text-sm font-semibold text-ink">
              Downloads & Imports
            </div>
            <div className="text-xs text-muted mt-0.5">
              {offlineTracks.length} saved · {formatBytes(totalOfflineBytes)}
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
                <ListMusic className="w-11 h-11 text-muted" />
              </div>
            )}
            <div>
              <div className="text-sm font-semibold text-ink truncate">
                {pl.name}
              </div>
              <div className="text-xs text-muted mt-0.5">
                {pl.tracks.length} {pl.tracks.length === 1 ? "song" : "songs"}
              </div>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Recently Played */}
      {combinedRecents.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-lg font-bold text-ink">
              <History className="w-4.5 h-4.5 text-secondary" />
              <h2>Recently Played</h2>
            </div>
            <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => {
              if (window.confirm("Clear your recent listening history across both sources?")) clearRecentlyPlayed();
            }}>Clear history</button>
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
