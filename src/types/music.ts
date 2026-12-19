export type MediaType = "song" | "album" | "artist" | "playlist" | "video";

export interface ArtistRef {
  id?: string | null;
  name: string;
}

export interface AlbumRef {
  id?: string | null;
  name: string;
}

export interface Track {
  videoId: string;
  title: string;
  artist: string;
  artists?: ArtistRef[];
  album?: AlbumRef | null;
  durationSeconds: number;
  durationLabel: string;
  thumbnail: string;
  thumbnailHigh?: string;
  explicit?: boolean;
  year?: number | null;
  source?: "ytmusic" | "curated";
}

export interface AlbumSummary {
  browseId: string;
  playlistId?: string | null;
  title: string;
  artist: string;
  year?: number | null;
  thumbnail: string;
  type?: string;
  explicit?: boolean;
}

export interface ArtistSummary {
  browseId: string;
  name: string;
  subscribers?: string;
  thumbnail: string;
}

export interface PlaylistSummary {
  playlistId: string;
  browseId?: string;
  title: string;
  author?: string;
  trackCount?: number;
  thumbnail: string;
  description?: string;
}

export interface HomeSectionItem {
  kind: "song" | "album" | "playlist" | "artist";
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  track?: Track;
  album?: AlbumSummary;
  playlist?: PlaylistSummary;
  artist?: ArtistSummary;
}

export interface HomeSection {
  id: string;
  title: string;
  subtitle?: string;
  layout?: "carousel" | "quick-picks" | "hero";
  items: HomeSectionItem[];
}

export type ExploreSubView =
  | "main"
  | "new_releases"
  | "charts"
  | "moods"
  | "mood"
  | "podcasts";

export interface ExploreRoute {
  view: ExploreSubView;
  params?: string;
  title?: string;
  accentColor?: string;
}

export interface ExploreMoodCategory {
  view: "mood" | "charts";
  title: string;
  params: string;
  colorHex: string;
}

export interface ExploreRankedTrack {
  rank: string;
  track: Track;
}

export interface ExploreEpisodeItem {
  id: string;
  videoId: string;
  title: string;
  subtitle: string;
  durationText?: string;
  thumbnail: string;
  track: Track;
}

export interface ExploreVideoItem {
  videoId: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  track: Track;
}

export interface ExplorePagePayload {
  view: ExploreSubView;
  title: string;
  accentColor?: string;
  newAlbumsAndSingles: HomeSectionItem[];
  moodsAndGenres: ExploreMoodCategory[];
  moodGroups: Array<{ title: string; items: ExploreMoodCategory[] }>;
  trendingTracks: ExploreRankedTrack[];
  newMusicVideos: ExploreVideoItem[];
  popularEpisodes: ExploreEpisodeItem[];
  extraShelves: HomeSection[];
}

export interface SearchSuggestionsResponse {
  query: string;
  suggestions: string[];
  topResult: {
    kind: "song" | "video" | "album" | "artist" | "playlist";
    track?: Track;
    album?: AlbumSummary;
    artist?: ArtistSummary;
    playlist?: PlaylistSummary;
  } | null;
  songs: Track[];
  videos: Track[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  playlists: PlaylistSummary[];
}

export interface LyricLine {
  timeMs: number;
  timeSeconds: number;
  text: string;
}

export interface LyricsResponse {
  found: boolean;
  synced: boolean;
  instrumental?: boolean;
  trackName?: string;
  artistName?: string;
  source?: "lrclib" | "ytmusic" | "none";
  lines: LyricLine[];
  plainLyrics?: string;
}

export interface PaletteColors {
  vibrant: string;
  darkVibrant: string;
  lightVibrant: string;
  muted: string;
  darkMuted: string;
  accent: string;
}

export interface UserPlaylist {
  id: string;
  name: string;
  description?: string;
  createdAt: number;
  updatedAt: number;
  tracks: Track[];
}

export interface LibraryExportPayload {
  version: 1;
  exportedAt: string;
  likedSongs: Track[];
  playlists: UserPlaylist[];
  recentlyPlayed: Track[];
}

export type RepeatMode = "off" | "all" | "one";

export type NavTab = "home" | "new" | "radio" | "search" | "library";

export type LiveHistoryItemKind = "song" | "album" | "playlist";

export interface LiveHistoryEntry {
  key: string;
  kind: LiveHistoryItemKind;
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  explicit?: boolean;
  timestamp: number;
  source: "local";
  track?: Track;
  album?: AlbumSummary;
  playlist?: PlaylistSummary;
}
