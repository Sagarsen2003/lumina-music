"use client";

import React, { useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Compass,
  Heart,
  Home,
  Library,
  ListMusic,
  Plus,
  Radio,
  RefreshCw,
} from "lucide-react";
import type { NavTab, PlaylistSummary } from "@/types/music";
import { useLibrary } from "@/context/LibraryContext";
import { ArtworkImage } from "@/components/ui/LiquidGlass";

interface SidebarProps {
  activeTab: NavTab;
  selectedPlaylistId: string | null;
  selectedSyncedPlaylistId: string | null;
  isCollapsed: boolean;
  onSelectTab: (tab: NavTab) => void;
  onSelectPlaylist: (playlistId: string) => void;
  onSelectSyncedPlaylist: (playlist: PlaylistSummary) => void;
  onQuickCreatePlaylist: () => void;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "home", label: "Home", shortLabel: "Home", icon: Home },
  { id: "new", label: "Explore", shortLabel: "Explore", icon: Compass },
  { id: "radio", label: "Radio", shortLabel: "Radio", icon: Radio },
  { id: "library", label: "Library", shortLabel: "Library", icon: Library },
];

export function Sidebar({
  activeTab,
  selectedPlaylistId,
  selectedSyncedPlaylistId,
  isCollapsed,
  onSelectTab,
  onSelectPlaylist,
  onSelectSyncedPlaylist,
  onQuickCreatePlaylist,
}: SidebarProps) {
  const {
    likedSongs,
    playlists,
    syncedPlaylists,
    personalMixes,
    isAuthenticated,
    isSyncing,
    refreshSync,
  } = useLibrary();

  const [tooltip, setTooltip] = useState<{
    label: string;
    top: number;
    left: number;
  } | null>(null);

  const showTooltip = (e: React.MouseEvent<HTMLElement>, label: string) => {
    if (!isCollapsed) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setTooltip({
      label,
      top: rect.top + rect.height / 2,
      left: rect.right + 12,
    });
  };

  const hideTooltip = () => setTooltip(null);

  const allCloudPlaylists = [...syncedPlaylists, ...personalMixes];

  return (
    <>
      <aside
        style={{ width: isCollapsed ? 80 : 244 }}
        className="hidden md:flex flex-col shrink-0 h-full z-20 transition-[width] duration-200 ease-out"
      >
        <div
          className={`flex flex-col h-full overflow-hidden ${
            isCollapsed ? "px-1.5 pt-2 pb-4 items-center" : "px-3 pt-2 pb-4"
          }`}
        >
          {/* Primary Navigation */}
          <nav className={`w-full space-y-1 ${isCollapsed ? "flex flex-col items-center" : ""}`}>
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                activeTab === item.id &&
                !selectedPlaylistId &&
                !selectedSyncedPlaylistId;

              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => onSelectTab(item.id)}
                  aria-label={item.label}
                  className={`relative flex items-center transition-[transform,colors] duration-150 ease-out active:scale-[0.96] cursor-pointer ${
                    isCollapsed
                      ? "w-[68px] py-2.5 flex-col justify-center gap-1 rounded-2xl hover:scale-[1.03]"
                      : "w-full gap-3 px-3.5 py-2.5 rounded-2xl text-[14px] font-medium"
                  } ${
                    active
                      ? "text-white"
                      : "text-white/65 hover:text-white hover:bg-white/[0.07]"
                  }`}
                >
                  {active && (
                    <span className="absolute inset-0 bg-white/[0.12] rounded-2xl transition-opacity duration-150" />
                  )}
                  <Icon
                    className={`relative z-10 w-[19px] h-[19px] shrink-0 ${
                      active ? "text-white" : "text-white/70"
                    }`}
                  />
                  {isCollapsed ? (
                    <span className="relative z-10 text-[10px] font-medium leading-tight tracking-tight truncate max-w-full px-1">
                      {item.shortLabel}
                    </span>
                  ) : (
                    <span className="relative z-10 truncate">{item.label}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Subtle Divider */}
          <div className="my-3 w-full h-px bg-white/[0.08] shrink-0" />

          {/* Playlists Section Header (Hidden when minimized) */}
          {!isCollapsed && (
            <div className="flex items-center justify-between px-2.5 mb-2 w-full shrink-0">
              <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/45">
                Playlists
              </span>
              <div className="flex items-center gap-1">
                {isAuthenticated && (
                  <button
                    type="button"
                    onClick={() => void refreshSync()}
                    title="Sync Google / YouTube Music Library"
                    className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white/80 transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${isSyncing ? "animate-spin" : ""}`}
                    />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onQuickCreatePlaylist}
                  title="New Playlist"
                  className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center text-white/80 transition-transform duration-150 hover:scale-110 active:scale-90 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Scrollable Playlists Rail */}
          <div
            className={`flex-1 w-full overflow-y-auto overflow-x-hidden glass-scroll space-y-1.5 ${
              isCollapsed ? "flex flex-col items-center py-0.5" : "pr-0.5"
            }`}
          >
            {/* Liked Songs */}
            <button
              type="button"
              onClick={() => onSelectPlaylist("liked")}
              onMouseEnter={(e) =>
                showTooltip(e, `Liked Songs (${likedSongs.length})`)
              }
              onMouseLeave={hideTooltip}
              aria-label="Liked Songs"
              className={`flex items-center transition-[transform,colors] duration-150 ease-out active:scale-[0.96] cursor-pointer shrink-0 ${
                isCollapsed
                  ? "w-11 h-11 justify-center rounded-2xl hover:scale-[1.06]"
                  : "w-full justify-between px-3 py-2 rounded-xl text-[13px]"
              } ${
                selectedPlaylistId === "liked"
                  ? "bg-white/[0.13] text-white"
                  : "text-white/70 hover:text-white hover:bg-white/[0.07]"
              }`}
            >
              <span
                className={`flex items-center ${
                  isCollapsed ? "justify-center" : "gap-2.5 truncate"
                }`}
              >
                <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-pink-600 flex items-center justify-center shrink-0 shadow-sm">
                  <Heart className="w-3.5 h-3.5 text-white fill-white" />
                </span>
                {!isCollapsed && (
                  <span className="truncate font-medium">Liked Songs</span>
                )}
              </span>
              {!isCollapsed && (
                <span className="text-[11px] text-white/45 ml-2 shrink-0">
                  {likedSongs.length}
                </span>
              )}
            </button>

            {/* Local Custom Playlists */}
            {playlists.map((pl) => {
              const active = selectedPlaylistId === pl.id;
              return (
                <button
                  type="button"
                  key={pl.id}
                  onClick={() => onSelectPlaylist(pl.id)}
                  onMouseEnter={(e) =>
                    showTooltip(e, `${pl.name} (${pl.tracks.length})`)
                  }
                  onMouseLeave={hideTooltip}
                  aria-label={pl.name}
                  className={`flex items-center transition-[transform,colors] duration-150 ease-out active:scale-[0.96] cursor-pointer shrink-0 ${
                    isCollapsed
                      ? "w-11 h-11 justify-center rounded-2xl hover:scale-[1.06]"
                      : "w-full justify-between px-3 py-2 rounded-xl text-[13px]"
                  } ${
                    active
                      ? "bg-white/[0.13] text-white"
                      : "text-white/70 hover:text-white hover:bg-white/[0.07]"
                  }`}
                >
                  <span
                    className={`flex items-center ${
                      isCollapsed ? "justify-center" : "gap-2.5 truncate"
                    }`}
                  >
                    {pl.tracks[0]?.thumbnail ? (
                      <ArtworkImage
                        src={pl.tracks[0].thumbnail}
                        alt={pl.name}
                        className="w-7 h-7 shrink-0"
                        roundedClass="rounded-lg"
                      />
                    ) : (
                      <span className="w-7 h-7 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                        <ListMusic className="w-3.5 h-3.5 text-white/75" />
                      </span>
                    )}
                    {!isCollapsed && (
                      <span className="truncate font-medium">{pl.name}</span>
                    )}
                  </span>
                  {!isCollapsed && (
                    <span className="text-[11px] text-white/40 ml-2 shrink-0">
                      {pl.tracks.length}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Synced Google / YouTube Music Playlists */}
            {allCloudPlaylists.map((pl) => {
              const active = selectedSyncedPlaylistId === pl.playlistId;
              return (
                <button
                  type="button"
                  key={`sync-${pl.playlistId}`}
                  onClick={() => onSelectSyncedPlaylist(pl)}
                  onMouseEnter={(e) => showTooltip(e, pl.title)}
                  onMouseLeave={hideTooltip}
                  aria-label={pl.title}
                  className={`flex items-center transition-[transform,colors] duration-150 ease-out active:scale-[0.96] cursor-pointer shrink-0 ${
                    isCollapsed
                      ? "w-11 h-11 justify-center rounded-2xl hover:scale-[1.06]"
                      : "w-full justify-between px-3 py-2 rounded-xl text-[13px]"
                  } ${
                    active
                      ? "bg-white/[0.13] text-white"
                      : "text-white/70 hover:text-white hover:bg-white/[0.07]"
                  }`}
                >
                  <span
                    className={`flex items-center ${
                      isCollapsed ? "justify-center" : "gap-2.5 truncate"
                    }`}
                  >
                    <ArtworkImage
                      src={pl.thumbnail}
                      alt={pl.title}
                      className="w-7 h-7 shrink-0"
                      roundedClass="rounded-lg"
                    />
                    {!isCollapsed && (
                      <span className="truncate font-medium">{pl.title}</span>
                    )}
                  </span>
                  {!isCollapsed && typeof pl.trackCount === "number" && (
                    <span className="text-[11px] text-white/40 ml-2 shrink-0">
                      {pl.trackCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {!isCollapsed && (
            <div className="mt-2 pt-2.5 px-3 border-t border-white/[0.06] flex items-center gap-2.5 text-[11px] text-white/40 shrink-0">
              <Link
                href="/privacy"
                className="hover:text-white/80 transition-colors"
              >
                Privacy
              </Link>
              <span aria-hidden="true">·</span>
              <Link
                href="/terms"
                className="hover:text-white/80 transition-colors"
              >
                Terms
              </Link>
            </div>
          )}
        </div>
      </aside>

      {/* Crisp Liquid Glass Hover Tooltip for Minimized Rail */}
      {isCollapsed &&
        tooltip &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              top: tooltip.top,
              left: tooltip.left,
            }}
            className="fixed -translate-y-1/2 z-[60] pointer-events-none liquid-glass-elevated px-3 py-1.5 rounded-full text-xs font-medium text-white whitespace-nowrap shadow-2xl"
          >
            {tooltip.label}
          </div>,
          document.body
        )}
    </>
  );
}
