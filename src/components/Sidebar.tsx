"use client";

import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { APPLE_SPRING } from "@/lib/motion";
import Image from "next/image";
import Link from "next/link";
import { Bookmark, Compass, Download, Heart, Home, Menu, Pin, Plus, Radio, Search, X } from "lucide-react";
import type { NavTab } from "@/types/music";
import { isNativeTrack } from "@/lib/collection";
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
  audioOnly: boolean;
  activeTab: NavTab;
  collapsed: boolean;
  onToggle: () => void;
  onSelectTab: (tab: NavTab) => void;
  selectedPlaylistId: string | null;
  onSelectPlaylist: (playlistId: string) => void;
  onQuickCreatePlaylist: (title: string) => void;
}

function trackCount(count: number) {
  return count + (count === 1 ? " track" : " tracks");
}

export function Sidebar({
  audioOnly, activeTab, collapsed, onToggle, onSelectTab, selectedPlaylistId,
  onSelectPlaylist, onQuickCreatePlaylist,
}: SidebarProps) {
  const drawer = useRef<HTMLDialogElement>(null);
  const create = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState("");
  const { likedSongs, playlists } = useLibrary();
  const visibleCount = (tracks: typeof likedSongs) => audioOnly
    ? tracks.filter(t => isNativeTrack(t.videoId)).length : tracks.length;
  const likedCount = visibleCount(likedSongs);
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
      key: playlist.id, title: playlist.name, subtitle: trackCount(visibleCount(playlist.tracks)), icon: null,
      active: selectedPlaylistId === playlist.id, select: () => onSelectPlaylist(playlist.id),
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

  const renderNav = (drawerNav = false) => (
    <nav aria-label="Main navigation" className="music-nav">
      {navigation.map(({ id, label, icon: Icon }) => {
        const active = activeTab === id && !selectedPlaylistId;
        return (
          <button key={id} type="button" title={label} aria-label={label}
            className={id === "search" ? "mobile-search" : undefined}
            aria-current={active ? "page" : undefined} onClick={() => selectTab(id)}>
            {active && !drawerNav && (
              <motion.i aria-hidden className="nav-selection" layoutId="active-tab"
                transition={APPLE_SPRING} />
            )}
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
      </div>
      <div className="playlist-scroll glass-scroll">
        {rows.map(({key, title, subtitle, icon: Icon, active, select}) => (
          <button key={key} type="button" aria-label={title} title={title} aria-current={active || undefined}
            onClick={() => { drawer.current?.close(); select(); }}
            className={Icon ? "playlist-row playlist-shortcut" : "playlist-row"}>
            {Icon && <Icon size={20} className="rail-icon" />}
            <span className="playlist-copy">
              <strong className="block truncate">{title}</strong>
              <small>{key === "liked" && <Pin size={11} fill="currentColor" />} {key === "liked" && likedCount ? subtitle + " · " + likedCount : subtitle}</small>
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
      {renderNav()}
      <div className="desktop-playlists">{list}</div>
      <dialog ref={drawer} aria-label="Playlists" className="playlist-menu"
        onClick={event => { if (event.target === event.currentTarget) drawer.current?.close(); }}>
        <div className="playlist-drawer">
          <div className="rail-heading">
            <button type="button" className="music-round grid" aria-label="Close playlists"
              onClick={() => drawer.current?.close()}><X size={20} /></button>
            {brand}
          </div>
          {renderNav(true)}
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
