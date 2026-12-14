"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Bookmark, Compass, Download, Heart, Home, Menu, Pin, Plus, Radio, RefreshCw, Search, X } from "lucide-react";
import type { NavTab, PlaylistSummary } from "@/types/music";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";

const navigation = [
  { id: "home", label: "Home", icon: Home },
  { id: "new", label: "Explore", icon: Compass },
  { id: "radio", label: "Radio", icon: Radio },
  { id: "library", label: "Library", icon: Bookmark },
  { id: "search", label: "Search", icon: Search },
] as const;

interface SidebarProps {
  activeTab: NavTab;
  collapsed: boolean;
  onToggle: () => void;
  onSelectTab: (tab: NavTab) => void;
  selectedPlaylistId: string | null;
  selectedSyncedPlaylistId: string | null;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectSyncedPlaylist: (playlist: PlaylistSummary) => void;
  onQuickCreatePlaylist: (title: string) => void;
}

function trackCount(count: number) {
  return count + (count === 1 ? " track" : " tracks");
}

export function Sidebar({
  activeTab, collapsed, onToggle, onSelectTab, selectedPlaylistId, selectedSyncedPlaylistId,
  onSelectPlaylist, onSelectSyncedPlaylist, onQuickCreatePlaylist,
}: SidebarProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  const create = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const { likedSongs, playlists, syncedPlaylists, personalMixes, isAuthenticated, isSyncing, refreshSync } = useLibrary();
  const { offlineTracks } = useOffline();

  const rows = [
    {
      key: "liked", title: "Liked Songs", subtitle: "Auto playlist", icon: Heart,
      active: selectedPlaylistId === "liked", select: () => onSelectPlaylist("liked"),
    },
    {
      key: "offline", title: "Downloads", subtitle: trackCount(offlineTracks.length) + " on device", icon: Download,
      active: selectedPlaylistId === "offline", select: () => onSelectPlaylist("offline"),
    },
    ...playlists.map(playlist => ({
      key: playlist.id, title: playlist.name, subtitle: trackCount(playlist.tracks.length), icon: null,
      active: selectedPlaylistId === playlist.id, select: () => onSelectPlaylist(playlist.id),
    })),
    ...[...syncedPlaylists, ...personalMixes].map(playlist => ({
      key: "sync-" + playlist.playlistId, title: playlist.title, icon: null,
      subtitle: playlist.author || (playlist.trackCount == null ? "YouTube Music" : trackCount(playlist.trackCount)),
      active: selectedSyncedPlaylistId === playlist.playlistId, select: () => onSelectSyncedPlaylist(playlist),
    })),
  ];

  const selectTab = (id: NavTab) => {
    drawer.current?.close();
    onSelectTab(id);
  };

  const brand = (
    <button type="button" className="music-brand" onClick={() => selectTab("home")} aria-label="Lumina Music home">
      <Image src="/lumina-logo.png" alt="" width={36} height={36} unoptimized />
      <span>Lumina Music</span>
    </button>
  );

  const nav = (
    <nav aria-label="Main navigation" className="music-nav">
      {navigation.map(({ id, label, icon: Icon }) => {
        const active = activeTab === id && !selectedPlaylistId && !selectedSyncedPlaylistId;
        return (
          <button key={id} type="button" title={label} aria-label={label}
            className={id === "search" ? "mobile-search" : undefined}
            aria-current={active ? "page" : undefined} onClick={() => selectTab(id)}>
            <Icon size={21} strokeWidth={1.85} fill={active && (id === "home" || id === "library") ? "currentColor" : "none"} aria-hidden />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );

  const list = (
    <div className="playlist-list flex flex-col min-h-0">
      <div className="playlist-tools">
        <button type="button" className="playlist-create" aria-label="New playlist" title="New playlist"
          onClick={() => { setName(""); create.current?.showModal(); }}>
          <Plus size={21} /><span>New playlist</span>
        </button>
        {isAuthenticated && (
          <button type="button" className="music-round grid" aria-label="Sync library"
            disabled={isSyncing} onClick={() => void refreshSync()}>
            <RefreshCw size={16} className={isSyncing ? "animate-spin" : ""} />
          </button>
        )}
      </div>
      <div className="playlist-scroll glass-scroll">
        {rows.map(({key, title, subtitle, icon: Icon, active, select}) => (
          <button key={key} type="button" aria-label={title} title={title} aria-current={active || undefined}
            onClick={() => { drawer.current?.close(); select(); }}
            className={Icon ? "playlist-row playlist-shortcut" : "playlist-row"}>
            {Icon && <Icon size={20} className="rail-icon" />}
            <span className="playlist-copy">
              <strong className="block truncate">{title}</strong>
              <small>{key === "liked" && <Pin size={11} fill="currentColor" />} {key === "liked" && likedSongs.length ? subtitle + " · " + likedSongs.length : subtitle}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="playlist-links">
        <Link href="/privacy">Privacy</Link>
        <Link href="/terms">Terms</Link>
      </div>
    </div>
  );

  return (
    <>
      <div className="rail-heading">
        <button type="button" className="rail-toggle music-round" onClick={onToggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} aria-expanded={!collapsed}>
          <Menu size={21} />
        </button>
        <button type="button" aria-haspopup="dialog" aria-label="Open playlists"
          title="Playlists" onClick={() => drawer.current?.showModal()} className="music-round playlist-open">
          <Menu size={21} />
        </button>
        {brand}
      </div>
      {nav}
      <div className="desktop-playlists">{list}</div>
      <dialog ref={drawer} aria-label="Playlists" className="playlist-menu"
        onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="playlist-drawer">
          <div className="rail-heading">
            <button type="button" className="music-round grid" aria-label="Close playlists"
              onClick={() => drawer.current?.close()}><X size={20} /></button>
            {brand}
          </div>
          {nav}
          {list}
        </div>
      </dialog>
      <dialog ref={create} aria-labelledby="create-title" className="playlist-editor liquid-glass-menu">
        <form onSubmit={event => {
          event.preventDefault();
          if (!name.trim()) return;
          create.current?.close();
          drawer.current?.close();
          onQuickCreatePlaylist(name.trim());
        }}>
          <h2 id="create-title" className="text-xl font-bold">New playlist</h2>
          <input aria-label="Playlist name" placeholder="Playlist name" autoFocus value={name}
            maxLength={120} onChange={event => setName(event.target.value)} />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => create.current?.close()}>Cancel</button>
            <button type="submit" disabled={!name.trim()}>Create</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
