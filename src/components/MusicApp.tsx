"use client";

import { isNativeTrack } from "@/lib/collection";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ExpandedPlayer } from "@/components/ExpandedPlayer";
import { QueueDrawer } from "@/components/QueueDrawer";
import { EqModal } from "@/components/EqModal";
import { LibraryView } from "@/components/LibraryView";
import dynamic from "next/dynamic";
import Image from "next/image";
import { Moon, Sun, Compass, Home, Library, ListMusic, Radio, Search, Sparkles, X } from "lucide-react";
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
import {
  broadcastPlaybackActivity,
  useLiveHistorySyncEngine,
} from "@/lib/live-history";
import { AmbientMesh } from "@/components/AmbientMesh";
import { Sidebar } from "@/components/Sidebar";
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

const SearchView = dynamic(
  () => import("@/components/SearchView").then((m) => m.SearchView),
  { ssr: false }
);
const CollectionView = dynamic(
  () => import("@/components/CollectionView").then((m) => m.CollectionView),
  { ssr: false }
);

type FeedTab = Extract<NavTab, "home" | "radio">;

const navigation = [
  { id: "home", label: "Home", icon: Home },
  { id: "new", label: "Explore", icon: Compass },
  { id: "radio", label: "Radio", icon: Radio },
  { id: "library", label: "Library", icon: Library },
] as const;

function ThemeToggle() {
  const dark = useSyncExternalStore(
    subscribeToTheme,
    () => document.documentElement.dataset.theme === "dark",
    () => false
  );

  return (
    <button
      type="button"
      aria-label="Dark mode"
      title={dark ? "Use light mode" : "Use dark mode"}
      aria-pressed={dark}
      className="liquid-glass-pill music-round grid"
      onClick={() => {
        const theme = dark ? "light" : "dark";
        document.documentElement.dataset.theme = theme;
        try {
          localStorage.setItem("lumina:theme", theme);
        } catch { /* The current tab still uses the selected theme. */ }
        window.dispatchEvent(new Event("lumina-theme"));
      }}
    >
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}

function subscribeToTheme(notify: () => void) {
  window.addEventListener("lumina-theme", notify);
  return () => window.removeEventListener("lumina-theme", notify);
}

const HOME_CACHE_STORAGE_PREFIX = "liquid-glass-music:home-feed-v3:";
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

export function MusicApp({ showDownloads = false }: { showDownloads?: boolean }) {
  const {
    currentTrack,
    isPlaying,
    palette,
    playRadio,
    setQueueOpen,
    isQueueOpen,
    isExpandedPlayer,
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

  const searchRef = useRef<HTMLInputElement>(null);
  const mainRef = useRef<HTMLElement>(null);

  const [activeTab, setActiveTab] = useState<NavTab>(showDownloads ? "library" : "home");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    showDownloads ? "offline" : null
  );
  const [collectionStack, setCollectionStack] = useState<CollectionTarget[]>(
    []
  );
  const [quickSearchInput, setQuickSearchInput] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (isExpandedPlayer) return;
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (document.querySelector('dialog[open], [role="dialog"]')) return;
      if (event.target instanceof HTMLElement &&
        (event.target.matches("input, textarea, select") || event.target.isContentEditable)) return;
      event.preventDefault();
      setActiveTab("search");
      setCollectionStack([]);
      setSelectedPlaylistId(null);
      requestAnimationFrame(() => searchRef.current?.focus());
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, [isExpandedPlayer]);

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

  const handleStartRadio = (track: Track) => {
    if (isNativeTrack(track.videoId)) {
      showToast("Radio is only available for online music.");
      return;
    }
    playRadio(track);
    showToast(`Starting station from "${track.title}"…`);
  };

  const activeCollection =
    collectionStack.length > 0
      ? collectionStack[collectionStack.length - 1]
      : null;

  const selectedSyncedPlaylistId =
    activeCollection?.type === "synced-playlist" ? activeCollection.id : null;

  useEffect(() => {
    mainRef.current?.scrollTo(0, 0);
  }, [activeTab, activeCollection, selectedPlaylistId]);

  return (
    <ArtistNavigationProvider value={artistNavValue}>
    <div className="music-app relative h-dvh w-full overflow-hidden flex">
      <AmbientMesh palette={palette} isPlaying={isPlaying} />

      <header className="music-header" data-search={activeTab === "search" && !activeCollection}>
          <Sidebar
            selectedPlaylistId={selectedPlaylistId}
            selectedSyncedPlaylistId={selectedSyncedPlaylistId}
            onSelectPlaylist={handleSelectPlaylist}
            onSelectSyncedPlaylist={handleSelectSyncedPlaylist}
            onQuickCreatePlaylist={handleQuickCreatePlaylist}
          />
          <button type="button" className="music-brand" onClick={() => handleSelectTab("home")} aria-label="Lumina Music home">
            <Image src="/lumina-logo.png" alt="" width={36} height={36} unoptimized />
            <span>Lumina Music</span>
          </button>

        <nav aria-label="Main navigation" className="music-nav">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              aria-current={activeTab === id && !selectedPlaylistId && !selectedSyncedPlaylistId ? "page" : undefined}
              onClick={() => handleSelectTab(id)}
            >
              <Icon size={18} aria-hidden="true" />
              {label}
            </button>
          ))}
          <button type="button" className="mobile-search" aria-current={activeTab === "search" ? "page" : undefined}
            onClick={() => { handleSelectTab("search"); requestAnimationFrame(() => searchRef.current?.focus()); }}>
            <Search size={18} aria-hidden="true" />
            Search
          </button>
        </nav>

          <form
            role="search"
            className="music-search liquid-glass-search"
            onSubmit={(event) => {
              event.preventDefault();
              handleSelectTab("search");
            }}
          >
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchRef}
              aria-label="Search songs, artists, albums"
              placeholder="Search music"
              value={quickSearchInput}
              onChange={(event) => {
                setQuickSearchInput(event.target.value);
                handleSelectTab("search");
              }}
              onFocus={() => handleSelectTab("search")}
            />
            {quickSearchInput ? (
              <button type="button" aria-label="Clear search" onClick={() => {
                setQuickSearchInput("");
                searchRef.current?.focus();
              }}>
                <X size={16} />
              </button>
            ) : (
              <kbd aria-hidden="true">/</kbd>
            )}
          </form>

          <div className="music-actions">
            <ThemeToggle />
            {currentTrack && !isNativeTrack(currentTrack.videoId) && (
              <button
                type="button"
                onClick={() => handleStartRadio(currentTrack)}
                title="Start radio from current song"
                aria-label="Start radio from current song"
                className="liquid-glass-pill music-round hidden xl:grid"
              >
                <Radio size={18} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setQueueOpen(!isQueueOpen)}
              title="Queue & Up Next"
              aria-label="Queue & Up Next"
              className="liquid-glass-pill music-round grid"
            >
              <ListMusic size={18} />
            </button>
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

        <main ref={mainRef} className="music-main relative z-10 flex-1 min-w-0 min-h-0 overflow-y-auto glass-scroll">
          <div className="music-width">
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

      {/* Toast Notification */}
      {(toast || offlineError) && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-16 right-4 sm:right-6 max-w-[calc(100vw-2rem)] z-50 liquid-glass-elevated px-4 py-2.5 rounded-full flex items-center gap-2 text-xs font-medium text-ink shadow-2xl tab-fade-in"
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
          <span className="truncate">{toast || offlineError}</span>
        </div>
      )}

      {/* Bottom Floating Capsule Player & Mobile Dynamic Island */}
      <CapsulePlayer />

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
