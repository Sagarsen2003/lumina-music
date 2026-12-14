"use client";

import { useRef } from "react";
import Link from "next/link";
import { Download, Heart, ListMusic, Menu, Plus, RefreshCw, X } from "lucide-react";
import type { PlaylistSummary } from "@/types/music";
import { useLibrary } from "@/context/LibraryContext";
import { ArtworkImage } from "@/components/ui/LiquidGlass";

interface SidebarProps {
  selectedPlaylistId: string | null;
  selectedSyncedPlaylistId: string | null;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectSyncedPlaylist: (playlist: PlaylistSummary) => void;
  onQuickCreatePlaylist: () => void;
}

export function Sidebar({
  selectedPlaylistId,
  selectedSyncedPlaylistId,
  onSelectPlaylist,
  onSelectSyncedPlaylist,
  onQuickCreatePlaylist,
}: SidebarProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const {
    likedSongs, playlists, syncedPlaylists, personalMixes,
    isAuthenticated, isSyncing, refreshSync,
  } = useLibrary();

  const rows = [
    {
      key: "liked",
      title: "Liked Songs",
      count: likedSongs.length,
      thumbnail: undefined,
      active: selectedPlaylistId === "liked",
      select: () => onSelectPlaylist("liked"),
    },
    {
      key: "offline",
      title: "Downloads",
      count: undefined,
      thumbnail: undefined,
      active: selectedPlaylistId === "offline",
      select: () => onSelectPlaylist("offline"),
    },
    ...playlists.map((playlist) => ({
      key: playlist.id,
      title: playlist.name,
      count: playlist.tracks.length,
      thumbnail: playlist.tracks[0]?.thumbnail,
      active: selectedPlaylistId === playlist.id,
      select: () => onSelectPlaylist(playlist.id),
    })),
    ...[...syncedPlaylists, ...personalMixes].map((playlist) => ({
      key: "sync-" + playlist.playlistId,
      title: playlist.title,
      count: playlist.trackCount,
      thumbnail: playlist.thumbnail,
      active: selectedSyncedPlaylistId === playlist.playlistId,
      select: () => onSelectSyncedPlaylist(playlist),
    })),
  ];

  const list = (
        <div className="playlist-list flex flex-col min-h-0">
          <div className="flex items-center gap-1 mb-3">
            <h2 className="flex-1 text-sm font-semibold tracking-tight text-muted">Playlists</h2>
            {isAuthenticated && (
              <button type="button" className="music-round grid" aria-label="Sync library"
                onClick={() => void refreshSync()}>
                <RefreshCw size={16} className={isSyncing ? "animate-spin" : ""} />
              </button>
            )}
            <button type="button" className="music-round liquid-glass-pill grid"
              aria-label="New playlist" title="New playlist"
              onClick={() => { dialog.current?.close(); onQuickCreatePlaylist(); }}>
              <Plus size={18} />
            </button>
            <button type="button" className="music-round grid playlist-close" aria-label="Close playlists"
              onClick={() => dialog.current?.close()}>
              <X size={18} />
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto glass-scroll">
            {rows.map((row) => (
              <button key={row.key} type="button" aria-current={row.active || undefined}
                onClick={() => { dialog.current?.close(); row.select(); }}
                className="playlist-row">
                {row.thumbnail ? (
                  <ArtworkImage src={row.thumbnail} alt="" className="size-8 shrink-0" roundedClass="rounded-lg" />
                ) : (
                  <span className="size-8 shrink-0 grid place-items-center rounded-lg bg-white/10">
                    {row.key === "liked" ? <Heart size={18} className="text-rose-600 fill-current" /> : row.key === "offline" ? <Download size={18} /> : <ListMusic size={18} />}
                  </span>
                )}
                <span className="truncate">{row.title}</span>
                <span className="ml-auto text-xs text-muted">{row.count}</span>
              </button>
            ))}
          </div>
          <div className="flex gap-4 px-2 pt-4 mt-2 border-t border-current/10 text-xs">
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
          </div>
        </div>
  );

  return (
    <>
      <div className="desktop-playlists">{list}</div>
      <button type="button" aria-haspopup="dialog" aria-label="Open playlists"
        title="Playlists" onClick={() => dialog.current?.showModal()}
        className="music-round playlist-open hover:bg-white/25">
        <Menu size={19} />
      </button>
      <dialog ref={dialog} aria-label="Playlists"
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="playlist-menu liquid-glass-menu rounded-[26px]">
        {list}
      </dialog>
    </>
  );
}
