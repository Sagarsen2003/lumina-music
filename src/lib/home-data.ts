import type {
  AlbumSummary,
  ArtistSummary,
  HomeSection,
  LiveHistoryEntry,
  PlaylistSummary,
  SearchSuggestionsResponse,
  Track,
  UserPlaylist,
} from "@/types/music";
import { normalizeLiveHistoryKey } from "@/lib/live-history";
import type { SpeedDialEntry } from "@/lib/speed-dial";

export const MOOD_CHIPS = [
  "All",
  "Energize",
  "Relax",
  "Workout",
  "Focus",
  "Commute",
  "Feel Good",
  "Sad",
] as const;

export type MoodChip = (typeof MOOD_CHIPS)[number];

export interface DailyMixDefinition {
  id: "supermix" | "discover" | "replay" | "chill";
  title: string;
  badge: string;
  subtitle: string;
  gradientClass: string;
  glowRgba: string;
  searchFallback: string;
}

export const DAILY_MIX_DEFINITIONS: DailyMixDefinition[] = [
  {
    id: "supermix",
    title: "My Supermix",
    badge: "SUPERMIX",
    subtitle: "All your favorites & fresh discoveries blended",
    gradientClass:
      "from-rose-500/85 via-fuchsia-600/75 to-sky-500/80",
    glowRgba: "rgba(244, 63, 94, 0.34)",
    searchFallback: "popular top hits mix music",
  },
  {
    id: "discover",
    title: "Discover Mix",
    badge: "DISCOVER",
    subtitle: "Fresh sounds picked just beyond your rotation",
    gradientClass:
      "from-emerald-400/85 via-teal-500/75 to-blue-600/80",
    glowRgba: "rgba(45, 212, 191, 0.32)",
    searchFallback: "indie electronic alternative new music",
  },
  {
    id: "replay",
    title: "Replay Mix",
    badge: "REPLAY",
    subtitle: "Heavy rotation & songs you keep returning to",
    gradientClass:
      "from-amber-400/85 via-orange-500/75 to-rose-600/80",
    glowRgba: "rgba(251, 146, 60, 0.34)",
    searchFallback: "best replay hits music",
  },
  {
    id: "chill",
    title: "Chill Mix",
    badge: "CHILL",
    subtitle: "Downtempo grooves & late-night spatial textures",
    gradientClass:
      "from-indigo-500/85 via-blue-600/75 to-purple-500/80",
    glowRgba: "rgba(129, 140, 248, 0.34)",
    searchFallback: "chill ambient lofi downtempo music",
  },
];

function dedupeTracks(list: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of list) {
    if (!t?.videoId || seen.has(t.videoId)) continue;
    seen.add(t.videoId);
    out.push(t);
  }
  return out;
}

function hashScore(value: string, seed: number): number {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function buildSpeedDialPages(params: {
  pinnedEntries: SpeedDialEntry[];
  liveHistory?: LiveHistoryEntry[];
  mergedRecentlyPlayed: Track[];
  likedSongs?: Track[];
  subscribedArtists: ArtistSummary[];
  syncedPlaylists: PlaylistSummary[];
  personalMixes: PlaylistSummary[];
  localPlaylists: UserPlaylist[];
  savedAlbums: AlbumSummary[];
  sections: HomeSection[];
}): SpeedDialEntry[][] {
  const seen = new Set<string>();
  const collected: SpeedDialEntry[] = [];

  const canonicalKey = (entry: SpeedDialEntry): string => {
    if (entry.kind === "playlist" || entry.kind === "synced-playlist") {
      return `playlist:${entry.id.replace(/^VL/, "")}`;
    }
    return `${entry.kind}:${entry.id}`;
  };

  const pushUnique = (entry: SpeedDialEntry) => {
    const canon = canonicalKey(entry);
    if (collected.length >= 27 || !entry.id || seen.has(canon)) return;
    seen.add(canon);
    collected.push(entry);
  };

  // 1. Pinned favorites first
  for (const pinned of params.pinnedEntries) {
    pushUnique(pinned);
  }

  // 2. Real-time local + external YouTube Music playback activity (songs, albums & playlists)
  for (const item of params.liveHistory ?? []) {
    pushUnique({
      key: normalizeLiveHistoryKey(item.kind, item.id),
      kind: item.kind,
      id: item.id,
      title: item.title,
      subtitle: item.subtitle,
      thumbnail: item.thumbnail,
      explicit: item.explicit,
      track: item.track,
      album: item.album,
      playlist: item.playlist,
    });
  }

  // 3. User listening history (persisted LibraryContext tracks) & Google Liked Songs
  for (const track of [...params.mergedRecentlyPlayed, ...(params.likedSongs ?? []).slice(0, 8)]) {
    pushUnique({
      key: `song:${track.videoId}`,
      kind: "song",
      id: track.videoId,
      title: track.title,
      subtitle: track.artist,
      thumbnail: track.thumbnail,
      explicit: track.explicit,
      track,
    });
  }

  // 4. Top subscribed artists (rendered in circular frames)
  for (const artist of params.subscribedArtists.slice(0, 6)) {
    pushUnique({
      key: `artist:${artist.browseId}`,
      kind: "artist",
      id: artist.browseId,
      title: artist.name,
      subtitle: "Artist",
      thumbnail: artist.thumbnail,
      artist,
    });
  }

  // 5. Synced YouTube Music playlists & personal mixes
  for (const pl of [...params.personalMixes, ...params.syncedPlaylists].slice(0, 8)) {
    pushUnique({
      key: `synced-playlist:${pl.playlistId}`,
      kind: "synced-playlist",
      id: pl.playlistId,
      title: pl.title,
      subtitle:
        typeof pl.trackCount === "number"
          ? `${pl.trackCount} tracks`
          : pl.author || "Playlist",
      thumbnail: pl.thumbnail,
      playlist: pl,
    });
  }

  // 6. Saved albums
  for (const album of params.savedAlbums.slice(0, 6)) {
    pushUnique({
      key: `album:${album.browseId}`,
      kind: "album",
      id: album.browseId,
      title: album.title,
      subtitle: album.artist,
      thumbnail: album.thumbnail,
      explicit: album.explicit,
      album,
    });
  }

  // 7. Non-empty local playlists
  for (const local of params.localPlaylists) {
    if (local.tracks.length === 0) continue;
    pushUnique({
      key: `song:${local.tracks[0].videoId}`,
      kind: "song",
      id: local.tracks[0].videoId,
      title: local.tracks[0].title,
      subtitle: `${local.name} · ${local.tracks[0].artist}`,
      thumbnail: local.tracks[0].thumbnail,
      explicit: local.tracks[0].explicit,
      track: local.tracks[0],
    });
  }

  // 8. Fill remaining Speed Dial slots (up to 27) from home feed recommendations
  for (const sec of params.sections) {
    for (const item of sec.items) {
      if (collected.length >= 27) break;
      if (item.kind === "song" && item.track) {
        pushUnique({
          key: `song:${item.track.videoId}`,
          kind: "song",
          id: item.track.videoId,
          title: item.track.title,
          subtitle: item.track.artist,
          thumbnail: item.track.thumbnail,
          explicit: item.track.explicit,
          track: item.track,
        });
      } else if (item.kind === "album" && item.album) {
        pushUnique({
          key: `album:${item.album.browseId}`,
          kind: "album",
          id: item.album.browseId,
          title: item.album.title,
          subtitle: item.album.artist,
          thumbnail: item.album.thumbnail,
          explicit: item.album.explicit,
          album: item.album,
        });
      } else if (item.kind === "playlist" && item.playlist) {
        pushUnique({
          key: `playlist:${item.playlist.playlistId}`,
          kind: "playlist",
          id: item.playlist.playlistId,
          title: item.playlist.title,
          subtitle: item.playlist.author || "Playlist",
          thumbnail: item.playlist.thumbnail,
          playlist: item.playlist,
        });
      } else if (item.kind === "artist" && item.artist) {
        pushUnique({
          key: `artist:${item.artist.browseId}`,
          kind: "artist",
          id: item.artist.browseId,
          title: item.artist.name,
          subtitle: "Artist",
          thumbnail: item.artist.thumbnail,
          artist: item.artist,
        });
      }
    }
    if (collected.length >= 27) break;
  }

  const pages: SpeedDialEntry[][] = [];
  for (let i = 0; i < collected.length && pages.length < 3; i += 9) {
    pages.push(collected.slice(i, i + 9));
  }
  return pages;
}

export function buildListenAgainEntries(params: {
  liveHistory: LiveHistoryEntry[];
  mergedRecentlyPlayed: Track[];
  listenAgain: Track[];
  sections: HomeSection[];
}): LiveHistoryEntry[] {
  const seen = new Set<string>();
  const out: LiveHistoryEntry[] = [];

  const pushUnique = (entry: LiveHistoryEntry) => {
    if (out.length >= 20 || !entry.id) return;
    const canon = normalizeLiveHistoryKey(entry.kind, entry.id);
    if (seen.has(canon)) return;
    seen.add(canon);
    out.push({ ...entry, key: canon });
  };

  // 1. Live timestamp-ordered activity (songs, albums & playlists) first
  for (const entry of params.liveHistory) {
    pushUnique(entry);
  }

  // 2. Fallback recently played & YouTube Music Listen Again tracks
  const fallbackBase = Date.now() - 120_000;
  [...params.mergedRecentlyPlayed, ...params.listenAgain].forEach(
    (track, idx) => {
      pushUnique({
        key: normalizeLiveHistoryKey("song", track.videoId),
        kind: "song",
        id: track.videoId,
        title: track.title,
        subtitle: track.artist,
        thumbnail: track.thumbnail,
        explicit: track.explicit,
        timestamp: fallbackBase - idx * 1000,
        source: "local",
        track,
      });
    }
  );

  // 3. Any explicit Listen Again / Replay shelf from YT Music Home feed
  for (const sec of params.sections) {
    if (!/listen\s*again|history|replay/i.test(sec.title)) continue;
    sec.items.forEach((item, idx) => {
      if (item.kind === "song" && item.track) {
        pushUnique({
          key: normalizeLiveHistoryKey("song", item.track.videoId),
          kind: "song",
          id: item.track.videoId,
          title: item.track.title,
          subtitle: item.track.artist,
          thumbnail: item.track.thumbnail,
          explicit: item.track.explicit,
          timestamp: fallbackBase - 60_000 - idx * 1000,
          source: "ytmusic",
          track: item.track,
        });
      } else if (item.kind === "album" && item.album) {
        pushUnique({
          key: normalizeLiveHistoryKey("album", item.album.browseId),
          kind: "album",
          id: item.album.browseId,
          title: item.album.title,
          subtitle: item.album.artist,
          thumbnail: item.album.thumbnail,
          explicit: item.album.explicit,
          timestamp: fallbackBase - 60_000 - idx * 1000,
          source: "ytmusic",
          album: item.album,
        });
      } else if (item.kind === "playlist" && item.playlist) {
        pushUnique({
          key: normalizeLiveHistoryKey("playlist", item.playlist.playlistId),
          kind: "playlist",
          id: item.playlist.playlistId,
          title: item.playlist.title,
          subtitle: item.playlist.author || "Playlist",
          thumbnail: item.playlist.thumbnail,
          timestamp: fallbackBase - 60_000 - idx * 1000,
          source: "ytmusic",
          playlist: item.playlist,
        });
      }
    });
  }

  return out;
}

export function buildQuickPickTracks(params: {
  sections: HomeSection[];
  mergedRecentlyPlayed: Track[];
  likedSongs: Track[];
  seededRadioTracks?: Track[];
}): Track[] {
  const quickSectionTracks: Track[] = [];
  const otherSectionTracks: Track[] = [];

  for (const sec of params.sections) {
    const isQuick =
      sec.layout === "quick-picks" || /quick\s*picks/i.test(sec.title);
    for (const item of sec.items) {
      if (item.kind === "song" && item.track) {
        if (isQuick) {
          quickSectionTracks.push(item.track);
        } else {
          otherSectionTracks.push(item.track);
        }
      }
    }
  }

  const validSeeded = (params.seededRadioTracks ?? []).filter(
    (t) =>
      Boolean(t?.videoId && t?.title?.trim()) &&
      !t.thumbnail?.includes("meh_mini")
  );

  const blended = dedupeTracks([
    ...validSeeded,
    ...quickSectionTracks,
    ...params.mergedRecentlyPlayed.slice(0, 6),
    ...params.likedSongs.slice(0, 6),
    ...otherSectionTracks,
  ]);

  return blended.slice(0, 16);
}

export function buildForgottenFavorites(params: {
  syncedLikedSongs: Track[];
  likedSongs: Track[];
  mergedRecentlyPlayed: Track[];
  sections: HomeSection[];
  shuffleSeed: number;
}): Track[] {
  const recentTopIds = new Set(
    params.mergedRecentlyPlayed.slice(0, 4).map((t) => t.videoId)
  );

  // Older liked songs (skip top 3 most recently liked) + tail of listening history
  const olderSyncedLikes = params.syncedLikedSongs.slice(3).reverse();
  const olderLocalLikes = params.likedSongs.slice(3).reverse();
  const olderHistory = params.mergedRecentlyPlayed.slice(4);

  const primaryOlderPool = dedupeTracks([
    ...olderSyncedLikes,
    ...olderLocalLikes,
    ...olderHistory,
  ]).filter((t) => !recentTopIds.has(t.videoId));

  let pool = primaryOlderPool;
  if (pool.length < 8) {
    // Graceful throwback fill for brand-new / signed-out sessions
    const fallbackSongs = params.sections
      .filter((sec) => sec.id !== "trending-charts")
      .flatMap((sec) => sec.items)
      .map((item) => item.track)
      .filter((t): t is Track => Boolean(t))
      .filter((t) => !recentTopIds.has(t.videoId));
    pool = dedupeTracks([...primaryOlderPool, ...fallbackSongs.slice(4)]);
  }

  return [...pool]
    .sort(
      (a, b) =>
        hashScore(a.videoId, params.shuffleSeed) -
        hashScore(b.videoId, params.shuffleSeed)
    )
    .slice(0, 14);
}

export function getMixSeedThumbnails(
  mixId: DailyMixDefinition["id"],
  params: {
    mergedRecentlyPlayed: Track[];
    likedSongs: Track[];
    quickPickTracks: Track[];
  }
): string[] {
  const pools: Record<DailyMixDefinition["id"], Track[]> = {
    supermix: dedupeTracks([
      ...params.mergedRecentlyPlayed.slice(0, 3),
      ...params.likedSongs.slice(0, 3),
      ...params.quickPickTracks.slice(0, 4),
    ]),
    discover: dedupeTracks([
      ...params.quickPickTracks.slice(2, 8),
      ...params.likedSongs.slice(3, 8),
    ]),
    replay: dedupeTracks([
      ...params.mergedRecentlyPlayed.slice(0, 6),
      ...params.likedSongs.slice(0, 4),
      ...params.quickPickTracks,
    ]),
    chill: dedupeTracks([
      ...params.likedSongs.slice().reverse().slice(0, 4),
      ...params.quickPickTracks.slice(4, 10),
    ]),
  };

  return pools[mixId]
    .map((t) => t.thumbnail)
    .filter(Boolean)
    .slice(0, 4);
}

const DAILY_MIX_CACHE = new Map<string, { tracks: Track[]; cachedAt: number }>();
const DAILY_MIX_TTL_MS = 10 * 60 * 1000;

export async function generateDailyMixTracks(
  mix: DailyMixDefinition,
  params: {
    mergedRecentlyPlayed: Track[];
    likedSongs: Track[];
    quickPickTracks: Track[];
  }
): Promise<Track[]> {
  const recentIds = new Set(
    params.mergedRecentlyPlayed.slice(0, 6).map((t) => t.videoId)
  );

  const seedPool: Track[] = (() => {
    if (mix.id === "replay") {
      return dedupeTracks([
        ...params.mergedRecentlyPlayed,
        ...params.likedSongs,
        ...params.quickPickTracks,
      ]);
    }
    if (mix.id === "discover") {
      return dedupeTracks([
        ...params.likedSongs.slice(3),
        ...params.quickPickTracks.filter((t) => !recentIds.has(t.videoId)),
        ...params.quickPickTracks,
      ]);
    }
    if (mix.id === "chill") {
      return dedupeTracks([
        ...params.likedSongs.slice().reverse(),
        ...params.quickPickTracks.slice().reverse(),
        ...params.mergedRecentlyPlayed,
      ]);
    }
    return dedupeTracks([
      ...params.mergedRecentlyPlayed.slice(0, 4),
      ...params.likedSongs.slice(0, 4),
      ...params.quickPickTracks,
    ]);
  })();

  const selectedSeeds = seedPool.slice(0, 3);
  const cacheKey = `${mix.id}:${selectedSeeds.map((s) => s.videoId).join(",")}`;
  const cached = DAILY_MIX_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < DAILY_MIX_TTL_MS) {
    return cached.tracks;
  }

  const radioResults = await Promise.allSettled(
    selectedSeeds.map((seed) =>
      fetch(`/api/radio?videoId=${encodeURIComponent(seed.videoId)}`)
        .then((res) => (res.ok ? (res.json() as Promise<{ tracks?: Track[] }>) : { tracks: [] }))
        .then((data) => data.tracks ?? [])
    )
  );

  const radioTracks = radioResults.flatMap((res) =>
    res.status === "fulfilled" ? res.value : []
  );

  let combined: Track[];
  if (mix.id === "replay") {
    combined = dedupeTracks([
      ...params.mergedRecentlyPlayed,
      ...params.likedSongs.slice(0, 8),
      ...radioTracks,
    ]);
  } else if (mix.id === "discover") {
    const freshRadio = radioTracks.filter((t) => !recentIds.has(t.videoId));
    combined = dedupeTracks([...freshRadio, ...radioTracks, ...params.quickPickTracks]);
  } else if (mix.id === "chill") {
    // Include chill radio + tailored search query for cohesive downtempo vibe
    const chillSearch = await fetch(
      `/api/search?q=${encodeURIComponent(mix.searchFallback)}`
    )
      .then((res) =>
        res.ok ? (res.json() as Promise<SearchSuggestionsResponse>) : null
      )
      .catch(() => null);
    combined = dedupeTracks([
      ...(chillSearch?.songs ?? []),
      ...radioTracks,
      ...selectedSeeds,
    ]);
  } else {
    combined = dedupeTracks([
      ...selectedSeeds,
      ...radioTracks,
      ...params.likedSongs.slice(0, 8),
      ...params.quickPickTracks,
    ]);
  }

  if (combined.length < 25) {
    try {
      const searchRes = await fetch(
        `/api/search?q=${encodeURIComponent(mix.searchFallback)}`
      );
      if (searchRes.ok) {
        const searchData = (await searchRes.json()) as SearchSuggestionsResponse;
        combined = dedupeTracks([
          ...combined,
          ...(searchData.songs ?? []),
          ...params.quickPickTracks,
        ]);
      }
    } catch {
      // Keep radio tracks gathered so far
    }
  }

  const final25 = combined.slice(0, 25);
  if (final25.length > 0) {
    DAILY_MIX_CACHE.set(cacheKey, { tracks: final25, cachedAt: Date.now() });
  }
  return final25;
}
