"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { ListMusic, Menu, Radio, Search, Sparkles, X } from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  HomeSection,
  NavTab,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";
import { ArtistNavigationProvider } from "@/context/NavigationContext";
import { upgradeArtworkUrl } from "@/lib/format";
import {
  broadcastPlaybackActivity,
  useLiveHistorySyncEngine,
} from "@/lib/live-history";
import { AmbientMesh } from "@/components/AmbientMesh";
import { Sidebar } from "@/components/Sidebar";
import { MobileTabBar } from "@/components/MobileTabBar";
import { CapsulePlayer } from "@/components/CapsulePlayer";
import { HomeView } from "@/components/HomeView";
import { FeedView } from "@/components/FeedView";
import { prefetchExploreMain } from "@/components/ExploreView";
import type { CollectionTarget } from "@/components/CollectionView";
import { AuthControls } from "@/components/AuthControls";
import { ViewErrorBoundary } from "@/components/ViewErrorBoundary";

const ExploreView = dynamic(
  () => import("@/components/ExploreView").then((m) => m.ExploreView),
  { ssr: false }
);

const ExpandedPlayer = dynamic(
  () => import("@/components/ExpandedPlayer").then((m) => m.ExpandedPlayer),
  { ssr: false }
);
const QueueDrawer = dynamic(
  () => import("@/components/QueueDrawer").then((m) => m.QueueDrawer),
  { ssr: false }
);
const EqModal = dynamic(
  () => import("@/components/EqModal").then((m) => m.EqModal),
  { ssr: false }
);
const SearchView = dynamic(
  () => import("@/components/SearchView").then((m) => m.SearchView),
  { ssr: false }
);
const CollectionView = dynamic(
  () => import("@/components/CollectionView").then((m) => m.CollectionView),
  { ssr: false }
);
const LibraryView = dynamic(
  () => import("@/components/LibraryView").then((m) => m.LibraryView),
  { ssr: false }
);

type FeedTab = Extract<NavTab, "home" | "radio">;

const SIDEBAR_STORAGE_KEY = "liquid-glass-music:sidebar-collapsed";
const HOME_CACHE_STORAGE_PREFIX = "liquid-glass-music:home-feed-v3:";
const sidebarListeners = new Set<() => void>();
const homeCacheListeners = new Set<() => void>();
const homeCacheMemoMap = new Map<
  string,
  { raw: string | null; value: HomeSection[] | undefined }
>();

function getHomeCacheSnapshot(scopeKey: string): HomeSection[] | undefined {
  try {
    const key = `${HOME_CACHE_STORAGE_PREFIX}${scopeKey}`;
    const raw = window.localStorage.getItem(key);
    const prev = homeCacheMemoMap.get(key);
    if (prev && raw === prev.raw) return prev.value;
    if (!raw) {
      homeCacheMemoMap.set(key, { raw, value: undefined });
      return undefined;
    }
    const parsed = JSON.parse(raw) as unknown;
    const valid = Array.isArray(parsed)
      ? (parsed as HomeSection[]).filter(
          (sec) =>
            sec &&
            typeof sec === "object" &&
            typeof sec.id === "string" &&
            typeof sec.title === "string" &&
            Array.isArray(sec.items)
        )
      : [];
    const value = valid.length > 0 ? valid : undefined;
    homeCacheMemoMap.set(key, { raw, value });
    return value;
  } catch {
    return undefined;
  }
}

function getServerHomeCacheSnapshot(): HomeSection[] | undefined {
  return undefined;
}

function subscribeHomeCache(listener: () => void): () => void {
  homeCacheListeners.add(listener);
  return () => {
    homeCacheListeners.delete(listener);
  };
}

function persistHomeCacheSnapshot(scopeKey: string, sections: HomeSection[]) {
  if (!sections || sections.length === 0) return;
  try {
    const key = `${HOME_CACHE_STORAGE_PREFIX}${scopeKey}`;
    const serialized = JSON.stringify(sections.slice(0, 14));
    homeCacheMemoMap.set(key, { raw: serialized, value: sections });
    window.localStorage.setItem(key, serialized);
    for (const listener of homeCacheListeners) {
      listener();
    }
  } catch {
    // Ignore storage quota errors
  }
}

function clearHomeCacheSnapshot(scopeKey: string) {
  try {
    const key = `${HOME_CACHE_STORAGE_PREFIX}${scopeKey}`;
    homeCacheMemoMap.delete(key);
    window.localStorage.removeItem(key);
    for (const listener of homeCacheListeners) {
      listener();
    }
  } catch {
    // Ignore storage errors
  }
}

function getSidebarCollapsedSnapshot(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function subscribeSidebarCollapsed(listener: () => void): () => void {
  sidebarListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === SIDEBAR_STORAGE_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    sidebarListeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function setSidebarCollapsedStorage(collapsed: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
  for (const listener of sidebarListeners) {
    listener();
  }
}

export function MusicApp() {
  const {
    currentTrack,
    isPlaying,
    palette,
    playQueue,
    setQueueOpen,
    isQueueOpen,
  } = useAudio();
  const {
    createPlaylist,
    ytmConnected,
    isAuthenticated,
    userEmail,
    refreshSync,
  } = useLibrary();
  const { offlineError, clearOfflineError } = useOffline();
  const scopeKey = userEmail ? userEmail.toLowerCase() : "guest";
  const toastTimerRef = useRef<number | null>(null);
  const radioReqIdRef = useRef(0);

  const isSidebarCollapsed = useSyncExternalStore(
    subscribeSidebarCollapsed,
    getSidebarCollapsedSnapshot,
    () => false
  );

  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null
  );
  const [collectionStack, setCollectionStack] = useState<CollectionTarget[]>(
    []
  );
  const [quickSearchInput, setQuickSearchInput] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  const [feedCache, setFeedCache] = useState<
    Partial<Record<FeedTab, HomeSection[]>>
  >({});
  const [feedErrors, setFeedErrors] = useState<
    Partial<Record<FeedTab, boolean>>
  >({});

  const persistedHomeFeed = useSyncExternalStore(
    subscribeHomeCache,
    useCallback(() => getHomeCacheSnapshot(scopeKey), [scopeKey]),
    getServerHomeCacheSnapshot
  );

  const effectiveFeedCache = {
    ...feedCache,
    home: feedCache.home ?? persistedHomeFeed,
  };

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!offlineError) return;
    const timer = window.setTimeout(() => {
      clearOfflineError();
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [clearOfflineError, offlineError]);

  const fetchFeed = useCallback(async (tab: FeedTab, force = false) => {
    try {
      const res = await fetch(
        `/api/home?tab=${encodeURIComponent(tab)}${force ? `&t=${Date.now()}` : ""}`
      );
      if (!res.ok) {
        setFeedErrors((prev) => ({ ...prev, [tab]: true }));
        return;
      }
      const data = (await res.json()) as { sections?: HomeSection[] };
      if (Array.isArray(data.sections)) {
        setFeedCache((prev) => ({ ...prev, [tab]: data.sections }));
        if (tab === "home" && data.sections.length > 0) {
          persistHomeCacheSnapshot(scopeKey, data.sections);
        }
        setFeedErrors((prev) => ({ ...prev, [tab]: false }));
      } else {
        setFeedErrors((prev) => ({ ...prev, [tab]: true }));
      }
    } catch {
      setFeedErrors((prev) => ({ ...prev, [tab]: true }));
    }
  }, [scopeKey]);

  useEffect(() => {
    if (activeTab !== "home" && activeTab !== "radio") {
      return;
    }
    if (feedCache[activeTab] || feedErrors[activeTab]) {
      return;
    }
    let cancelled = false;
    fetch(`/api/home?tab=${encodeURIComponent(activeTab)}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ sections?: HomeSection[] }>) : null))
      .then((data) => {
        if (cancelled) return;
        if (data && Array.isArray(data.sections)) {
          setFeedCache((prev) => ({ ...prev, [activeTab]: data.sections }));
          if (activeTab === "home" && data.sections.length > 0) {
            persistHomeCacheSnapshot(scopeKey, data.sections);
          }
          setFeedErrors((prev) => ({ ...prev, [activeTab]: false }));
        } else {
          setFeedErrors((prev) => ({ ...prev, [activeTab]: true }));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setFeedErrors((prev) => ({ ...prev, [activeTab]: true }));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeTab, feedCache, feedErrors, scopeKey]);

  const lastOAuthSyncRef = useRef(0);

  const handleExternalPlaysDetected = useCallback(() => {
    showToast("Synced new plays from YouTube Music");
    if (ytmConnected) {
      void fetchFeed("home", true);
    }
    if (ytmConnected || isAuthenticated) {
      void refreshSync();
    }
  }, [fetchFeed, isAuthenticated, refreshSync, showToast, ytmConnected]);

  // Automatically keep Google OAuth Likes, Playlists & Subscriptions fresh on tab return
  useEffect(() => {
    if (!isAuthenticated) return;
    const syncGoogleAccountOnReturn = () => {
      if (document.visibilityState === "hidden") return;
      const now = Date.now();
      if (now - lastOAuthSyncRef.current < 25_000) return;
      lastOAuthSyncRef.current = now;
      void refreshSync();
    };
    window.addEventListener("focus", syncGoogleAccountOnReturn);
    document.addEventListener("visibilitychange", syncGoogleAccountOnReturn);
    return () => {
      window.removeEventListener("focus", syncGoogleAccountOnReturn);
      document.removeEventListener("visibilitychange", syncGoogleAccountOnReturn);
    };
  }, [isAuthenticated, refreshSync]);

  const { isSyncingLive, syncLiveHistoryNow } = useLiveHistorySyncEngine({
    scopeKey,
    ytmConnected,
    isAuthenticated,
    onExternalPlaysDetected: handleExternalPlaysDetected,
  });

  // Background pre-warm Explore & Radio tabs after Home settles so launch & active audio stay instant
  useEffect(() => {
    if (!feedCache.home) return;
    const timer = window.setTimeout(() => {
      prefetchExploreMain();
      if (!feedCache.radio) void fetchFeed("radio");
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [feedCache.home, feedCache.radio, fetchFeed]);

  // Refetch personalized home feed whenever BitChord session connects or disconnects
  useEffect(() => {
    const refreshHomeNow = () => {
      setFeedCache({});
      clearHomeCacheSnapshot(scopeKey);
      void fetchFeed("home", true);
    };
    window.addEventListener("ytm-bridge-connected", refreshHomeNow);
    window.addEventListener("ytm-bridge-disconnected", refreshHomeNow);
    return () => {
      window.removeEventListener("ytm-bridge-connected", refreshHomeNow);
      window.removeEventListener("ytm-bridge-disconnected", refreshHomeNow);
    };
  }, [fetchFeed, scopeKey]);

  useEffect(() => {
    if (!ytmConnected) return;
    let cancelled = false;
    fetch(`/api/home?tab=home&t=${Date.now()}`)
      .then((res) => res.json())
      .then((data: { sections?: HomeSection[] }) => {
        if (!cancelled && Array.isArray(data.sections)) {
          setFeedCache((prev) => ({ ...prev, home: data.sections }));
          persistHomeCacheSnapshot(scopeKey, data.sections);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [scopeKey, ytmConnected]);

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setSelectedPlaylistId(null);
    setCollectionStack([]);
  };

  const handleSelectPlaylist = (playlistId: string | null) => {
    setActiveTab("library");
    setSelectedPlaylistId(playlistId);
    setCollectionStack([]);
  };

  const handleSelectSyncedPlaylist = (playlist: PlaylistSummary) => {
    broadcastPlaybackActivity({ kind: "synced-playlist", playlist }, scopeKey);
    setSelectedPlaylistId(null);
    setCollectionStack([
      {
        type: "synced-playlist",
        id: playlist.playlistId,
        title: playlist.title,
        subtitle: playlist.author || "YouTube Music",
        thumbnail: playlist.thumbnail,
      },
    ]);
  };

  const handleQuickCreatePlaylist = () => {
    const created = createPlaylist("New Spatial Mix");
    setActiveTab("library");
    setSelectedPlaylistId(created.id);
    setCollectionStack([]);
    showToast(`Created "${created.name}"`);
  };

  const openAlbum = (album: AlbumSummary) => {
    broadcastPlaybackActivity({ kind: "album", album }, scopeKey);
    setCollectionStack((prev) => [
      ...prev,
      {
        type: "album",
        id: album.browseId,
        title: album.title,
        subtitle: album.artist,
        thumbnail: album.thumbnail,
      },
    ]);
  };

  const openPlaylist = (playlist: PlaylistSummary) => {
    broadcastPlaybackActivity({ kind: "playlist", playlist }, scopeKey);
    setCollectionStack((prev) => [
      ...prev,
      {
        type: "playlist",
        id: playlist.playlistId,
        title: playlist.title,
        subtitle: playlist.author,
        thumbnail: playlist.thumbnail,
      },
    ]);
  };

  const openArtist = useCallback((artist: ArtistSummary) => {
    setSelectedPlaylistId(null);
    setCollectionStack((prev) => {
      const top = prev[prev.length - 1];
      if (top?.type === "artist" && top.id === artist.browseId) return prev;
      return [
        ...prev,
        {
          type: "artist",
          id: artist.browseId,
          title: artist.name,
          subtitle: "Artist",
          thumbnail: artist.thumbnail,
        },
      ];
    });
  }, []);

  const openArtistByName = useCallback(
    (name: string, thumbnail?: string, explicitId?: string | null) => {
      const cleanName = name.trim() || "Artist";
      const rawId = explicitId?.trim() || "";
      const artistId =
        rawId && rawId.startsWith("UC")
          ? rawId
          : rawId || `lookup:${cleanName}`;

      setSelectedPlaylistId(null);
      setCollectionStack((prev) => {
        const top = prev[prev.length - 1];
        if (top?.type === "artist" && top.id === artistId) return prev;
        return [
          ...prev,
          {
            type: "artist",
            id: artistId,
            title: cleanName,
            subtitle: "Artist",
            thumbnail,
          },
        ];
      });
    },
    []
  );

  const openArtistFromTrack = useCallback(
    (track: Track) => {
      const primary = track.artists?.find((a) => a.name);
      const artistName =
        primary?.name || (track.artist || "").split(",")[0]?.trim() || "Artist";
      openArtistByName(artistName, track.thumbnail, primary?.id);
    },
    [openArtistByName]
  );

  const artistNavValue = useMemo(
    () => ({
      openArtist,
      openArtistByName,
      openArtistFromTrack,
    }),
    [openArtist, openArtistByName, openArtistFromTrack]
  );

  const handleStartRadio = async (track: Track) => {
    const reqId = ++radioReqIdRef.current;
    showToast(`Starting station from "${track.title}"…`);
    try {
      const q = `${track.artist} ${track.title}`.trim();
      const res = await fetch(
        `/api/radio?videoId=${encodeURIComponent(track.videoId)}&q=${encodeURIComponent(q)}`
      );
      const data = (await res.json()) as { tracks?: Track[] };
      if (radioReqIdRef.current !== reqId) return;
      const radioTracks = (data.tracks ?? []).filter(
        (t) => t.videoId !== track.videoId
      );
      playQueue([track, ...radioTracks], 0);
    } catch {
      if (radioReqIdRef.current !== reqId) return;
      playQueue([track], 0);
    }
  };

  const activeCollection =
    collectionStack.length > 0
      ? collectionStack[collectionStack.length - 1]
      : null;

  const selectedSyncedPlaylistId =
    activeCollection?.type === "synced-playlist" ? activeCollection.id : null;

  const highArt = currentTrack
    ? upgradeArtworkUrl(
        currentTrack.thumbnailHigh || currentTrack.thumbnail,
        720
      )
    : undefined;

  return (
    <ArtistNavigationProvider value={artistNavValue}>
    <div className="relative h-dvh w-full overflow-hidden flex flex-col text-white">
      {/* Dynamic Ambient Artwork Mesh */}
      <AmbientMesh
        palette={palette}
        artworkUrl={highArt}
        isPlaying={isPlaying}
      />

      {/* Unified Top Bar: Menu Toggle + Lumina Music Logo & Name (top-left) | Search | Actions */}
      <header className="relative z-[45] flex items-center justify-between gap-1.5 sm:gap-3 px-2.5 sm:px-5 pt-3 pb-2 shrink-0">
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setSidebarCollapsedStorage(!isSidebarCollapsed)}
            aria-label={isSidebarCollapsed ? "Expand Sidebar" : "Minimize Sidebar"}
            title={isSidebarCollapsed ? "Expand Sidebar" : "Minimize Sidebar"}
            className="hidden md:flex w-10 h-10 rounded-full items-center justify-center text-white/85 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab("home")}
            className="flex items-center gap-2 cursor-pointer"
          >
            <Image
              src="/lumina-logo.png"
              alt="Lumina Music"
              width={30}
              height={30}
              unoptimized
              className="w-[30px] h-[30px] shrink-0 object-contain drop-shadow-[0_2px_10px_rgba(244,63,94,0.35)]"
            />
            <span className="hidden min-[360px]:inline text-[16px] md:text-[18px] font-bold tracking-tight text-white whitespace-nowrap">
              Lumina <span className="hidden md:inline">Music</span>
            </span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setActiveTab("search");
            setCollectionStack([]);
            setSelectedPlaylistId(null);
          }}
          className="hidden sm:flex liquid-glass-search specular-shine rounded-full px-3.5 py-2 items-center gap-2.5 flex-1 max-w-md min-w-0"
        >
          <Search className="w-4 h-4 text-white/60 shrink-0" />
          <input
            type="text"
            value={quickSearchInput}
            onChange={(e) => {
              const val = e.target.value;
              setQuickSearchInput(val);
              if (val.trim()) {
                setActiveTab("search");
                setCollectionStack([]);
                setSelectedPlaylistId(null);
              }
            }}
            onFocus={() => {
              setActiveTab("search");
              setCollectionStack([]);
              setSelectedPlaylistId(null);
            }}
            placeholder="Search songs, artists, albums…"
            className="flex-1 bg-transparent text-[13px] text-white placeholder:text-white/45 focus:outline-none min-w-0"
          />
          {quickSearchInput && (
            <button
              type="button"
              onClick={() => {
                setQuickSearchInput("");
                setCollectionStack([]);
                setSelectedPlaylistId(null);
              }}
              aria-label="Clear top search"
              className="p-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </form>

        <div className="flex items-center gap-1 sm:gap-1.5 md:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectTab("search")}
            aria-label="Search"
            title="Search"
            className="sm:hidden liquid-glass-pill w-9 h-9 flex items-center justify-center rounded-full text-white/85 hover:text-white transition-transform duration-150 active:scale-[0.94] cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>

          {currentTrack && (
            <button
              type="button"
              onClick={() => handleStartRadio(currentTrack)}
              title="Start Radio from current song"
              className="hidden xl:inline-flex liquid-glass-pill px-3.5 py-2 rounded-full items-center gap-1.5 text-xs font-medium text-white/85 hover:text-white transition-transform duration-150 hover:scale-[1.04] active:scale-[0.94] cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5 text-rose-400" />
              <span>Create Station</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setQueueOpen(!isQueueOpen)}
            title="Queue & Up Next"
            aria-label="Queue & Up Next"
            className="liquid-glass-pill w-9 h-9 md:w-auto md:h-auto md:px-3.5 md:py-2 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-medium text-white/90 transition-transform duration-150 hover:scale-[1.04] active:scale-[0.94] cursor-pointer"
          >
            <ListMusic className="w-4 h-4" />
            <span className="hidden md:inline">Queue</span>
          </button>

          {/* Google Account Login + Connect YT Sync + Website Opacity Menu */}
          <AuthControls
            isSyncingLive={isSyncingLive}
            onSyncLiveNow={() => {
              if (ytmConnected || isAuthenticated) {
                void refreshSync();
              }
              void syncLiveHistoryNow({ manual: true }).then((res) => {
                if (res.newExternalCount === 0) {
                  showToast(
                    ytmConnected
                      ? "Synced with YouTube Music"
                      : isAuthenticated
                        ? "Synced Google Library & Recents"
                        : "Local live sync refreshed"
                  );
                }
              });
            }}
          />
        </div>
      </header>

      {/* Main Content Split: Borderless Left Rail + Spatial Canvas */}
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        <Sidebar
          activeTab={activeTab}
          selectedPlaylistId={selectedPlaylistId}
          selectedSyncedPlaylistId={selectedSyncedPlaylistId}
          isCollapsed={isSidebarCollapsed}
          onSelectTab={handleSelectTab}
          onSelectPlaylist={handleSelectPlaylist}
          onSelectSyncedPlaylist={handleSelectSyncedPlaylist}
          onQuickCreatePlaylist={handleQuickCreatePlaylist}
        />

        {/* Main Content Spatial Canvas */}
        <main className="flex-1 min-w-0 h-full overflow-y-auto glass-scroll relative">
          <div className="max-w-[1360px] mx-auto px-4 sm:px-8 pt-2 pb-44 md:pb-36 space-y-6">
            {/* Main Routed View (Instant swap with lightweight GPU fade) */}
            {activeCollection ? (
              <div
                key={`collection-${activeCollection.type}-${activeCollection.id}`}
                className="tab-fade-in"
              >
                <ViewErrorBoundary label={activeCollection.title}>
                  <CollectionView
                    target={activeCollection}
                    onBack={() =>
                      setCollectionStack((prev) => prev.slice(0, -1))
                    }
                    onOpenAlbum={openAlbum}
                    onOpenPlaylist={openPlaylist}
                    onOpenArtist={openArtist}
                    onStartRadio={handleStartRadio}
                    onShowToast={showToast}
                  />
                </ViewErrorBoundary>
              </div>
            ) : activeTab === "search" ? (
              <div key="tab-search" className="tab-fade-in">
                <ViewErrorBoundary label="Search">
                  <SearchView
                    query={quickSearchInput}
                    onQueryChange={setQuickSearchInput}
                    onOpenAlbum={openAlbum}
                    onOpenArtist={openArtist}
                    onOpenPlaylist={openPlaylist}
                    onOpenSyncedPlaylist={handleSelectSyncedPlaylist}
                    onOpenLibraryPlaylist={(playlistId) =>
                      handleSelectPlaylist(playlistId)
                    }
                    onStartRadio={handleStartRadio}
                  />
                </ViewErrorBoundary>
              </div>
            ) : activeTab === "library" ? (
              <div
                key={`tab-library-${selectedPlaylistId ?? "overview"}`}
                className="tab-fade-in"
              >
                <ViewErrorBoundary label="Library">
                  <LibraryView
                    selectedPlaylistId={selectedPlaylistId}
                    onSelectPlaylist={handleSelectPlaylist}
                    onStartRadio={handleStartRadio}
                    onOpenSyncedPlaylist={handleSelectSyncedPlaylist}
                    onOpenArtist={openArtist}
                    onOpenAlbum={openAlbum}
                  />
                </ViewErrorBoundary>
              </div>
            ) : activeTab === "home" ? (
              <div key="tab-home" className="tab-fade-in">
                <ViewErrorBoundary label="Home">
                  <HomeView
                    sections={effectiveFeedCache.home ?? []}
                    loading={!effectiveFeedCache.home && !feedErrors.home}
                    onRetry={() => {
                      setFeedErrors((prev) => ({ ...prev, home: false }));
                      void fetchFeed("home", true);
                    }}
                    onOpenAlbum={openAlbum}
                    onOpenArtist={openArtist}
                    onOpenPlaylist={openPlaylist}
                    onOpenSyncedPlaylist={handleSelectSyncedPlaylist}
                    onOpenLibraryPlaylist={(playlistId) =>
                      handleSelectPlaylist(playlistId)
                    }
                    onStartRadio={handleStartRadio}
                    onShowToast={showToast}
                  />
                </ViewErrorBoundary>
              </div>
            ) : activeTab === "new" ? (
              <div key="tab-explore" className="tab-fade-in">
                <ViewErrorBoundary label="Explore">
                  <ExploreView
                    onOpenAlbum={openAlbum}
                    onOpenArtist={openArtist}
                    onOpenPlaylist={openPlaylist}
                    onStartRadio={handleStartRadio}
                    onShowToast={showToast}
                  />
                </ViewErrorBoundary>
              </div>
            ) : (
              <div key={`tab-feed-${activeTab}`} className="tab-fade-in">
                <ViewErrorBoundary label={activeTab}>
                  <FeedView
                    tab={activeTab}
                    sections={effectiveFeedCache[activeTab] ?? []}
                    loading={
                      !effectiveFeedCache[activeTab] && !feedErrors[activeTab]
                    }
                    onRetry={() => {
                      setFeedErrors((prev) => ({
                        ...prev,
                        [activeTab]: false,
                      }));
                      void fetchFeed(activeTab, true);
                    }}
                    onOpenAlbum={openAlbum}
                    onOpenPlaylist={openPlaylist}
                    onOpenSyncedPlaylist={handleSelectSyncedPlaylist}
                    onOpenLikedSongs={() => handleSelectPlaylist("liked")}
                    onStartRadio={handleStartRadio}
                  />
                </ViewErrorBoundary>
              </div>
            )}
          </div>
        </main>
      </div>

      {/* Toast Notification */}
      {(toast || offlineError) && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 right-4 sm:right-6 max-w-[calc(100vw-2rem)] z-50 liquid-glass-elevated px-4 py-2.5 rounded-full flex items-center gap-2 text-xs font-medium text-white shadow-2xl tab-fade-in"
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">{toast || offlineError}</span>
        </div>
      )}

      {/* Bottom Floating Capsule Player & Mobile Dynamic Island */}
      <CapsulePlayer isSidebarCollapsed={isSidebarCollapsed} />

      {/* Mobile Floating Bottom Tab Bar */}
      <MobileTabBar activeTab={activeTab} onSelectTab={handleSelectTab} />

      {/* Expandable Full-Screen Now Playing & Time-Synced Lyrics */}
      {currentTrack && (
        <ViewErrorBoundary inline label="Now Playing">
          <ExpandedPlayer onStartRadio={handleStartRadio} />
        </ViewErrorBoundary>
      )}

      {/* Slide-over Up Next Queue with Drag-to-Reorder */}
      <ViewErrorBoundary inline label="Queue">
        <QueueDrawer />
      </ViewErrorBoundary>

      {/* 10-Band EQ, Normalization & Autoplay Modal */}
      <ViewErrorBoundary inline label="Audio Engine">
        <EqModal />
      </ViewErrorBoundary>
    </div>
    </ArtistNavigationProvider>
  );
}
