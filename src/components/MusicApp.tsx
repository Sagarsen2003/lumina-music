"use client";

import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { APPLE_SPRING_SOFT, PANEL_MOTION } from "@/lib/motion";
import { isNativeTrack } from "@/lib/collection";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { AudioCatalog, CatalogSwitch } from "@/components/AudioCatalog";
import "./audio-catalog.css";
import { ArtworkImage } from "@/components/ui/LiquidGlass";
import { YouTubeDock } from "@/components/YouTubeDock";
import { ExpandedPlayer } from "@/components/ExpandedPlayer";
import { QueueDrawer } from "@/components/QueueDrawer";
import { EqModal } from "@/components/EqModal";
import { LibraryView } from "@/components/LibraryView";
import dynamic from "next/dynamic";
import { Moon, Sun, ListMusic, Radio, Search, Sparkles, X } from "lucide-react";
import type {
  AlbumSummary,
  ArtistSummary,
  HomeSection,
  NavTab,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { useAudio } from "@/context/AudioContext";
import { writeSetting } from "@/lib/profile-settings";
import { useLibrary } from "@/context/LibraryContext";
import { useOffline } from "@/context/OfflineContext";
import { ArtistNavigationProvider } from "@/context/NavigationContext";
import { broadcastPlaybackActivity } from "@/lib/live-history";
import { AmbientMesh } from "@/components/AmbientMesh";
import { Sidebar } from "@/components/Sidebar";
import { CapsulePlayer } from "@/components/CapsulePlayer";
import { HomeView } from "@/components/HomeView";
import { FeedView } from "@/components/FeedView";
import { prefetchExploreMain, type ActiveSubView } from "@/components/ExploreView";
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

// Each view keeps its scroll position during exit. The dock and audio stay mounted.
function MusicPage({ children }: { children: React.ReactNode }) {
  const present = useIsPresent();
  return (
    <motion.main
      inert={!present}
      className="absolute inset-0 overflow-y-auto glass-scroll"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6, transition: { duration: .13 } }}
      transition={{ ...APPLE_SPRING_SOFT, opacity: { duration: .22 } }}
    >
      <div className="music-width">{children}</div>
    </motion.main>
  );
}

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
          writeSetting("theme", theme);
        } catch { /* The current tab still uses the selected theme. */ }
        window.dispatchEvent(new Event("lumina-theme"));
      }}
    >
      <span className="theme-symbol" key={String(dark)}>{dark ? <Sun size={18} /> : <Moon size={18} />}</span>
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

export function MusicApp({ showDownloads = false, initialArtistId }: {
  showDownloads?: boolean;
  initialArtistId?: string;
}) {
  const {
    currentTrack,
    activeEngine,
    isPlaying,
    isBuffering,
    streamError,
    palette,
    playRadio,
    leaveYouTube,
    setQueueOpen,
    isQueueOpen,
    isExpandedPlayer,
    setExpandedPlayer,
  } = useAudio();
  const {
    createPlaylist,
    scopeKey,
  } = useLibrary();
  const { offlineError, clearOfflineError } = useOffline();
  const toastTimerRef = useRef<number | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);

  const [playerPane, setPlayerPane] = useState<"player" | "lyrics" | "related">("player");
  const [youtube, setYoutube] = useState(Boolean(initialArtistId));
  const [genre, setGenre] = useState("All");
  const [collapsed, setCollapsed] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>(showDownloads ? "library" : "home");
  const [explorePage, setExplorePage] = useState<ActiveSubView>({ view: "main" });
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    showDownloads ? "offline" : null
  );
  const [collectionStack, setCollectionStack] = useState<CollectionTarget[]>(
    initialArtistId ? [{ type: "artist", id: initialArtistId, title: "Artist" }] : []
  );
  useEffect(() => {
    if (initialArtistId && !collectionStack.length && location.pathname.startsWith("/artist/")) {
      window.history.replaceState(null, "", "/");
    }
  }, [initialArtistId, collectionStack.length]);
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
      setCollapsed(false);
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
    if (!youtube || (activeTab !== "home" && activeTab !== "radio")) {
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
  }, [activeTab, feedCache, feedErrors, scopeKey, youtube]);

  // Background pre-warm Explore & Radio tabs after Home settles so launch & active audio stay instant
  useEffect(() => {
    if (!youtube || !feedCache.home) return;
    const timer = window.setTimeout(() => {
      prefetchExploreMain();
      if (!feedCache.radio) void fetchFeed("radio");
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [feedCache.home, feedCache.radio, fetchFeed, youtube]);

  const handleSelectTab = (tab: NavTab) => {
    if (tab === "new") setExplorePage({ view: "main" });
    setActiveTab(tab);
    setSelectedPlaylistId(null);
    setCollectionStack([]);
  };

  const handleSelectPlaylist = (playlistId: string | null) => {
    setActiveTab("library");
    setSelectedPlaylistId(playlistId);
    setCollectionStack([]);
  };

  const switcher = <CatalogSwitch youtube={youtube} select={next => {
    if (next === youtube) return;
    if (!next) leaveYouTube();
    setYoutube(next);
    setExplorePage({view: "main"});
  }} />;

  const handleQuickCreatePlaylist = (name: string) => {
    const created = createPlaylist(name);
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

  // Show the embed during startup and buffering so playback always starts
  // with a visible player. Pausing releases its space in both layouts.
  const onlineVideo = Boolean(
    currentTrack && activeEngine === "youtube" && !streamError && (isPlaying || isBuffering)
  );
  const activeCollection =
    collectionStack.length > 0
      ? collectionStack[collectionStack.length - 1]
      : null;

  return (
    <ArtistNavigationProvider value={artistNavValue}>
    <div data-online={onlineVideo} data-collapsed={collapsed} className="music-app relative h-dvh w-full overflow-hidden flex">
      <AmbientMesh palette={palette} isPlaying={isPlaying} />

      <header inert={isExpandedPlayer} className="music-header" data-search={activeTab === "search" && !activeCollection}>
          <Sidebar
            audioOnly={!youtube}
            activeTab={activeTab}
            collapsed={collapsed}
            onToggle={() => setCollapsed(value => !value)}
            onSelectTab={tab => {
              handleSelectTab(tab);
              if (tab === "search") {
                setCollapsed(false);
                requestAnimationFrame(() => searchRef.current?.focus());
              }
            }}
            selectedPlaylistId={selectedPlaylistId}
            onSelectPlaylist={handleSelectPlaylist}
            onQuickCreatePlaylist={handleQuickCreatePlaylist}
          />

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

          <div className="video-rail" aria-hidden="true" />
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
            <AuthControls />
          </div>
      </header>

      <div className="video-strip" inert={isExpandedPlayer}>
        {onlineVideo && currentTrack && (
          <button className="strip-cover" aria-label="Show album artwork and controls"
            onClick={() => { setPlayerPane("player"); setExpandedPlayer(true); }}>
            <ArtworkImage src={currentTrack.thumbnail} alt="" className="aspect-square object-cover shadow-md" />
            <span className="font-semibold truncate">{currentTrack.title}</span>
            <span className="text-secondary truncate">{currentTrack.artist}</span>
          </button>
        )}
        <div className="video-slot" aria-hidden="true" />
      </div>
      <YouTubeDock visible={onlineVideo} expanded={isExpandedPlayer} pane={playerPane} />
      <div inert={isExpandedPlayer} className="music-main relative z-10 flex-1 min-w-0 min-h-0 overflow-hidden">
        <AnimatePresence initial={false}>
          {activeCollection ? (
            <MusicPage key={`collection-${activeCollection.type}-${activeCollection.id}`}>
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
            </MusicPage>
          ) : !youtube && activeTab !== "library" ? (
            <MusicPage key={"audio-" + activeTab}>
              <ViewErrorBoundary label="Audio catalog">
                <AudioCatalog tab={activeTab} query={quickSearchInput} openAlbum={openAlbum}
                  switcher={switcher} genre={genre} onGenre={setGenre} />
              </ViewErrorBoundary>
            </MusicPage>
          ) : activeTab === "search" ? (
            <MusicPage key="tab-search">
              {switcher}
              <ViewErrorBoundary label="Search">
                <SearchView
                  query={quickSearchInput}
                  onQueryChange={setQuickSearchInput}
                  onOpenAlbum={openAlbum}
                  onOpenArtist={openArtist}
                  onOpenPlaylist={openPlaylist}
                  onOpenLibraryPlaylist={(playlistId) =>
                    handleSelectPlaylist(playlistId)
                  }
                  onStartRadio={handleStartRadio}
                />
              </ViewErrorBoundary>
            </MusicPage>
          ) : activeTab === "library" ? (
            <MusicPage key={`tab-library-${selectedPlaylistId ?? "overview"}`}>
              {selectedPlaylistId !== "offline" && switcher}
              <ViewErrorBoundary label="Library">
                <LibraryView audioOnly={!youtube}
                  selectedPlaylistId={selectedPlaylistId}
                  onSelectPlaylist={handleSelectPlaylist}
                  onStartRadio={handleStartRadio}
                />
              </ViewErrorBoundary>
            </MusicPage>
          ) : activeTab === "home" ? (
            <MusicPage key="tab-home">
              {switcher}
              <ViewErrorBoundary label="Home">
                <HomeView key={scopeKey}
                  sections={effectiveFeedCache.home ?? []}
                  loading={!effectiveFeedCache.home && !feedErrors.home}
                  onRetry={() => {
                    setFeedErrors((prev) => ({ ...prev, home: false }));
                    void fetchFeed("home", true);
                  }}
                  onOpenAlbum={openAlbum}
                  onOpenArtist={openArtist}
                  onOpenPlaylist={openPlaylist}
                  onOpenLibraryPlaylist={(playlistId) =>
                    handleSelectPlaylist(playlistId)
                  }
                  onStartRadio={handleStartRadio}
                  onShowToast={showToast}
                />
              </ViewErrorBoundary>
            </MusicPage>
          ) : activeTab === "new" ? (
            <MusicPage key="tab-explore">
              {switcher}
              <ViewErrorBoundary label="Explore">
                <ExploreView
                  subView={explorePage}
                  setSubView={setExplorePage}
                  onOpenAlbum={openAlbum}
                  onOpenArtist={openArtist}
                  onOpenPlaylist={openPlaylist}
                  onStartRadio={handleStartRadio}
                  onShowToast={showToast}
                />
              </ViewErrorBoundary>
            </MusicPage>
          ) : (
            <MusicPage key={`tab-feed-${activeTab}`}>
              {switcher}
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
                  onStartRadio={handleStartRadio}
                />
              </ViewErrorBoundary>
            </MusicPage>
          )}
        </AnimatePresence>
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {(toast || offlineError) && (
          <motion.div
            {...PANEL_MOTION}
            key={toast || offlineError}
            role="status"
            aria-live="polite"
            className="fixed top-16 right-4 sm:right-6 max-w-[calc(100vw-2rem)] z-50 liquid-glass-elevated px-4 py-2.5 rounded-full flex items-center gap-2 text-xs font-medium text-ink shadow-2xl"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-800 shrink-0" />
            <span className="truncate">{toast || offlineError}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Bottom Floating Capsule Player & Mobile Dynamic Island */}
      <CapsulePlayer onExpand={(lyrics = false) => {
        setPlayerPane(lyrics ? "lyrics" : "player");
        setExpandedPlayer(true);
      }} />

      {/* Expandable Full-Screen Now Playing & Time-Synced Lyrics */}
      {currentTrack && (
        <ViewErrorBoundary inline label="Now Playing">
          <ExpandedPlayer showVideo={onlineVideo} pane={playerPane} setPane={setPlayerPane} onStartRadio={handleStartRadio} />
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
