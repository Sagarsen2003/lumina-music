import type YTMusic from "ytmusic-api";
import type {
  AlbumSummary,
  ArtistSummary,
  ExploreEpisodeItem,
  ExploreMoodCategory,
  ExplorePagePayload,
  ExploreRankedTrack,
  ExploreSubView,
  ExploreVideoItem,
  HomeSection,
  HomeSectionItem,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { formatTime, upgradeArtworkUrl } from "@/lib/format";
import {
  getYtMusic,
  normalizeAlbum,
  normalizePlaylist,
  normalizeSong,
} from "@/lib/server/ytmusic-client";

type YtmConstructRequest = (
  endpoint: string,
  body?: Record<string, unknown>,
  query?: Record<string, string>
) => Promise<Record<string, unknown>>;

function invokeBrowse(
  yt: YTMusic,
  browseId: string,
  params?: string
): Promise<Record<string, unknown>> {
  const body: Record<string, unknown> = { browseId };
  if (params) body.params = params;
  return (
    yt as unknown as { constructRequest: YtmConstructRequest }
  ).constructRequest("browse", body, {});
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function collectRunsText(node: any): string {
  const runs = node?.runs;
  if (Array.isArray(runs)) {
    return runs.map((r) => String(r?.text ?? "")).join("").trim();
  }
  if (typeof node?.simpleText === "string") return node.simpleText.trim();
  if (typeof node?.text === "string") return node.text.trim();
  return "";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractBestThumbUrl(renderer: any, targetSize = 600): string {
  const lists = [
    renderer?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails,
    renderer?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails,
    renderer?.thumbnail?.thumbnails,
  ];
  for (const thumbs of lists) {
    if (!Array.isArray(thumbs) || thumbs.length === 0) continue;
    const sorted = [...thumbs].sort(
      (a, b) => Number(b?.width ?? 0) - Number(a?.width ?? 0)
    );
    const url = String(sorted[0]?.url ?? "");
    if (url) return upgradeArtworkUrl(url, targetSize);
  }
  return "";
}

function argbIntToHex(raw: unknown): string {
  const num = Number(raw);
  if (!Number.isFinite(num) || num === 0) return "#64d2ff";
  // Convert unsigned 32-bit ARGB integer (e.g. 4288988671) to RRGGBB hex
  const rgb = (num >>> 0) & 0xffffff;
  return `#${rgb.toString(16).padStart(6, "0")}`;
}

function parseDurationText(text: string | undefined): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (/^\d{1,2}(:\d{2}){1,2}$/.test(trimmed)) {
    const parts = trimmed.split(":").reverse().map((n) => Number(n));
    return (parts[0] || 0) + (parts[1] || 0) * 60 + (parts[2] || 0) * 3600;
  }
  // Parse verbose YT Music video/podcast durations like "2 min 55 sec" or "1 hr 12 min"
  let total = 0;
  const hrMatch = /(\d+)\s*hr/i.exec(trimmed);
  const minMatch = /(\d+)\s*min/i.exec(trimmed);
  const secMatch = /(\d+)\s*sec/i.exec(trimmed);
  if (hrMatch) total += Number(hrMatch[1]) * 3600;
  if (minMatch) total += Number(minMatch[1]) * 60;
  if (secMatch) total += Number(secMatch[1]);
  return total;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseNavigationButton(renderer: any): ExploreMoodCategory | null {
  if (!renderer || typeof renderer !== "object") return null;
  const title = collectRunsText(renderer.buttonText);
  const browseEndpoint = renderer.clickCommand?.browseEndpoint;
  // Charts also has params, but its params are not a mood category ID.
  const destination = browseEndpoint?.browseId;
  if (destination !== "FEmusic_charts" && destination !== "FEmusic_moods_and_genres_category") {
    return null;
  }
  const params = String(browseEndpoint?.params ?? "");
  if (!title || !params) return null;
  return {
    view: destination === "FEmusic_charts" ? "charts" : "mood",
    title,
    params,
    colorHex: argbIntToHex(renderer?.solid?.leftStripeColor),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseTwoRowExploreCard(twoRow: any): {
  item: HomeSectionItem | null;
  video: ExploreVideoItem | null;
} {
  if (!twoRow || typeof twoRow !== "object") return { item: null, video: null };
  const title = collectRunsText(twoRow.title);
  if (!title) return { item: null, video: null };

  const navEndpoint =
    twoRow.navigationEndpoint || twoRow.title?.runs?.[0]?.navigationEndpoint;
  const browseId = String(navEndpoint?.browseEndpoint?.browseId ?? "");
  const pageType = String(
    navEndpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType ?? ""
  );
  const watchVideoId = String(
    navEndpoint?.watchEndpoint?.videoId ||
      twoRow?.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content
        ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
        ?.videoId ||
      ""
  );
  const watchPlaylistId = String(
    navEndpoint?.watchPlaylistEndpoint?.playlistId ||
      twoRow.thumbnailOverlay?.musicItemThumbnailOverlayRenderer?.content
        ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchPlaylistEndpoint
        ?.playlistId ||
      ""
  );

  const subRuns = Array.isArray(twoRow.subtitle?.runs)
    ? twoRow.subtitle.runs
    : [];
  const subtitle = collectRunsText(twoRow.subtitle) || "YouTube Music";
  const isWidescreen =
    twoRow.aspectRatio === "MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_RECTANGLE_16_9";
  const thumb = extractBestThumbUrl(twoRow, isWidescreen ? 720 : 600);
  const thumbHigh = extractBestThumbUrl(twoRow, 1080) || thumb;

  const isExplicit = Array.isArray(twoRow.subtitleBadges)
    ? twoRow.subtitleBadges.some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (b: any) =>
          b?.musicInlineBadgeRenderer?.icon?.iconType === "MUSIC_EXPLICIT_BADGE"
      )
    : false;

  // Artists extracted from subtitle runs
  const artists: Array<{ id: string | null; name: string }> = [];
  let parsedDurationSec = 0;
  for (const run of subRuns) {
    const txt = String(run?.text ?? "").trim();
    if (!txt || txt === "•" || txt === "," || txt === "&") continue;
    const runPage =
      run?.navigationEndpoint?.browseEndpoint
        ?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig
        ?.pageType ?? "";
    const runBrowse = run?.navigationEndpoint?.browseEndpoint?.browseId ?? null;
    if (
      runPage === "MUSIC_PAGE_TYPE_ARTIST" ||
      runPage === "MUSIC_PAGE_TYPE_USER_CHANNEL"
    ) {
      artists.push({ id: runBrowse, name: txt });
    } else if (!parsedDurationSec && parseDurationText(txt) > 0) {
      parsedDurationSec = parseDurationText(txt);
    }
  }

  // Album / Single / EP
  if (browseId && pageType === "MUSIC_PAGE_TYPE_ALBUM") {
    const cleanSubtitle = subtitle.replace(/^(?:Single|Album|EP)\s*•\s*/i, "");
    const artistLabel =
      artists.length > 0
        ? artists.map((a) => a.name).join(", ")
        : cleanSubtitle || "Album";
    const album: AlbumSummary = {
      browseId,
      title,
      artist: artistLabel,
      thumbnail: thumb,
      type: /^Single/i.test(subtitle)
        ? "Single"
        : /^EP/i.test(subtitle)
          ? "EP"
          : "Album",
      explicit: isExplicit,
    };
    return {
      item: {
        kind: "album",
        id: browseId,
        title,
        subtitle,
        thumbnail: thumb,
        album,
      },
      video: null,
    };
  }

  // Artist card
  if (browseId && pageType === "MUSIC_PAGE_TYPE_ARTIST") {
    const artist: ArtistSummary = {
      browseId,
      name: title,
      thumbnail: thumb,
    };
    return {
      item: {
        kind: "artist",
        id: browseId,
        title,
        subtitle: subtitle || "Artist",
        thumbnail: thumb,
        artist,
      },
      video: null,
    };
  }

  // Podcast Show (`MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE`) or Playlist
  const isShow = pageType === "MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE" || browseId.startsWith("MPSP");
  if (isShow || pageType === "MUSIC_PAGE_TYPE_PLAYLIST" || (!watchVideoId && watchPlaylistId)) {
    // Podcast browse IDs open a show page. Playback uses its underlying playlist.
    const playlistId = isShow
      ? watchPlaylistId || browseId.replace(/^MPSP/, "")
      : browseId.replace(/^VL/, "") || watchPlaylistId;
    if (!playlistId) return { item: null, video: null };
    const playlist: PlaylistSummary = {
      playlistId,
      browseId: browseId || `VL${playlistId}`,
      title,
      author: subtitle,
      thumbnail: thumb,
    };
    return {
      item: {
        kind: "playlist",
        id: playlistId,
        title,
        subtitle,
        thumbnail: thumb,
        playlist,
      },
      video: null,
    };
  }

  // Music Video or Direct Song/Podcast Episode
  const resolvedVideoId =
    watchVideoId || (browseId.startsWith("MPED") ? browseId.slice(4) : "");
  if (resolvedVideoId) {
    const artistName =
      artists.length > 0
        ? artists.map((a) => a.name).join(", ")
        : subtitle
            .split("•")
            .find((part) => !/views?|min|sec|hr/i.test(part))
            ?.trim() || "YouTube Music";
    const track: Track = {
      videoId: resolvedVideoId,
      title,
      artist: artistName,
      artists: artists.length > 0 ? artists : [{ id: null, name: artistName }],
      album: null,
      durationSeconds: parsedDurationSec,
      durationLabel:
        parsedDurationSec > 0 ? formatTime(parsedDurationSec) : "0:00",
      thumbnail: thumb,
      thumbnailHigh: thumbHigh,
      explicit: isExplicit,
      source: "ytmusic",
    };
    const item: HomeSectionItem = {
      kind: "song",
      id: resolvedVideoId,
      title,
      subtitle,
      thumbnail: thumb,
      track,
    };
    const video: ExploreVideoItem | null = isWidescreen
      ? {
          videoId: resolvedVideoId,
          title,
          subtitle,
          thumbnail: thumb,
          track,
        }
      : null;
    return { item, video };
  }

  return { item: null, video: null };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseRankedResponsiveRow(renderer: any, fallbackRank: number): ExploreRankedTrack | { artist: ArtistSummary } | null {
  if (!renderer || typeof renderer !== "object") return null;
  const flexCols = Array.isArray(renderer.flexColumns) ? renderer.flexColumns : [];
  const titleCol = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const subCol = flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
  const title = collectRunsText(titleCol);
  if (!title) return null;

  const customIndex = collectRunsText(
    renderer.customIndexColumn?.musicCustomIndexColumnRenderer?.text
  );
  const rank = customIndex || String(fallbackRank);
  const thumb = extractBestThumbUrl(renderer, 540);
  const thumbHigh = extractBestThumbUrl(renderer, 1080) || thumb;

  const browseEndpoint =
    titleCol?.runs?.[0]?.navigationEndpoint?.browseEndpoint ??
    renderer.navigationEndpoint?.browseEndpoint;
  const pageType = String(
    browseEndpoint?.browseEndpointContextSupportedConfigs
      ?.browseEndpointContextMusicConfig?.pageType ?? ""
  );
  const browseId = String(browseEndpoint?.browseId ?? "");

  if (browseId && pageType === "MUSIC_PAGE_TYPE_ARTIST") {
    return {
      artist: {
        browseId,
        name: title,
        subscribers: collectRunsText(subCol) || undefined,
        thumbnail: thumb,
      },
    };
  }

  const videoId =
    renderer?.playlistItemData?.videoId ||
    renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
      ?.videoId ||
    titleCol?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ||
    "";
  if (!videoId) return null;

  const subRuns = Array.isArray(subCol?.runs) ? subCol.runs : [];
  const artists: Array<{ id: string | null; name: string }> = [];
  let album: { id: string | null; name: string } | null = null;
  let durationSeconds = 0;

  for (const run of subRuns) {
    const txt = String(run?.text ?? "").trim();
    if (!txt || txt === "•" || txt === "," || txt === "&") continue;
    const runPage =
      run?.navigationEndpoint?.browseEndpoint
        ?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig
        ?.pageType ?? "";
    const runBrowse = run?.navigationEndpoint?.browseEndpoint?.browseId ?? null;
    if (runPage === "MUSIC_PAGE_TYPE_ALBUM") {
      album = { id: runBrowse, name: txt };
    } else if (
      runPage === "MUSIC_PAGE_TYPE_ARTIST" ||
      runPage === "MUSIC_PAGE_TYPE_USER_CHANNEL"
    ) {
      artists.push({ id: runBrowse, name: txt });
    } else if (!durationSeconds && parseDurationText(txt) > 0) {
      durationSeconds = parseDurationText(txt);
    }
  }

  const artistName =
    artists.length > 0
      ? artists.map((a) => a.name).join(", ")
      : collectRunsText(subCol).split("•")[0]?.trim() || "YouTube Music";

  const isExplicit = Array.isArray(renderer?.badges)
    ? renderer.badges.some(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (b: any) =>
          b?.musicInlineBadgeRenderer?.icon?.iconType === "MUSIC_EXPLICIT_BADGE"
      )
    : false;

  return {
    rank,
    track: {
      videoId,
      title,
      artist: artistName,
      artists: artists.length > 0 ? artists : [{ id: null, name: artistName }],
      album,
      durationSeconds,
      durationLabel: durationSeconds > 0 ? formatTime(durationSeconds) : "0:00",
      thumbnail: thumb,
      thumbnailHigh: thumbHigh,
      explicit: isExplicit,
      source: "ytmusic",
    },
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseMultiRowEpisode(renderer: any): ExploreEpisodeItem | null {
  if (!renderer || typeof renderer !== "object") return null;
  const title = collectRunsText(renderer.title);
  const videoId =
    renderer?.onTap?.watchEndpoint?.videoId ||
    renderer?.overlay?.musicItemThumbnailOverlayRenderer?.content
      ?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
      ?.videoId ||
    "";
  if (!title || !videoId) return null;

  const showTitle = collectRunsText(renderer.secondTitle) || "Podcast";
  const subtitle = collectRunsText(renderer.subtitle);
  const durationText = collectRunsText(
    renderer?.playbackProgress?.musicPlaybackProgressRenderer?.durationText
  )
    .replace(/^\s*•\s*/, "")
    .trim();
  const durationSeconds = parseDurationText(durationText);
  const thumb = extractBestThumbUrl(renderer, 540);
  const thumbHigh = extractBestThumbUrl(renderer, 1080) || thumb;

  const track: Track = {
    videoId,
    title,
    artist: showTitle,
    artists: [{ id: null, name: showTitle }],
    album: null,
    durationSeconds,
    durationLabel: durationSeconds > 0 ? formatTime(durationSeconds) : "0:00",
    thumbnail: thumb,
    thumbnailHigh: thumbHigh,
    source: "ytmusic",
  };

  return {
    id: videoId,
    videoId,
    title,
    subtitle: [showTitle, subtitle].filter(Boolean).join(" · "),
    durationText: durationText || undefined,
    thumbnail: thumb,
    track,
  };
}

export async function fetchYtMusicExplorePage(
  view: ExploreSubView,
  params?: string,
  customTitle?: string
): Promise<ExplorePagePayload> {
  const yt = await getYtMusic();

  let browseId = "FEmusic_explore";
  let title = "Explore";
  if (view === "new_releases") {
    browseId = "FEmusic_new_releases";
    title = "New releases";
  } else if (view === "charts") {
    browseId = "FEmusic_charts";
    title = "Charts";
  } else if (view === "moods") {
    browseId = "FEmusic_moods_and_genres";
    title = "Moods and genres";
  } else if (view === "mood" && params) {
    browseId = "FEmusic_moods_and_genres_category";
    title = customTitle || "Mood & Genre";
  } else if (view === "podcasts") {
    browseId = "FEmusic_non_music_audio";
    title = "Podcasts";
  }

  const raw = await invokeBrowse(
    yt,
    browseId,
    view === "mood" ? params : undefined
  );

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rootTabs = (raw as any)?.contents?.singleColumnBrowseResultsRenderer?.tabs;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const slrContents: any[] =
    rootTabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];

  const headerTitle = collectRunsText(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (raw as any)?.header?.musicHeaderRenderer?.title
  );
  if (headerTitle && view !== "main") {
    title = headerTitle;
  }

  const newAlbumsAndSingles: HomeSectionItem[] = [];
  const moodsAndGenres: ExploreMoodCategory[] = [];
  const moodGroups: Array<{ title: string; items: ExploreMoodCategory[] }> = [];
  const trendingTracks: ExploreRankedTrack[] = [];
  const newMusicVideos: ExploreVideoItem[] = [];
  const popularEpisodes: ExploreEpisodeItem[] = [];
  const extraShelves: HomeSection[] = [];

  for (let sIdx = 0; sIdx < slrContents.length; sIdx++) {
    const holder = slrContents[sIdx];
    const shelf =
      holder?.musicCarouselShelfRenderer ||
      holder?.musicShelfRenderer ||
      holder?.gridRenderer;
    if (!shelf) continue;

    const header =
      shelf.header?.musicCarouselShelfBasicHeaderRenderer ||
      shelf.header?.musicShelfBasicHeaderRenderer ||
      shelf.header?.gridHeaderRenderer;
    const shelfTitle = collectRunsText(header?.title) || collectRunsText(shelf.title);
    const children = Array.isArray(shelf.contents)
      ? shelf.contents
      : Array.isArray(shelf.items)
        ? shelf.items
        : [];
    if (children.length === 0) continue;

    // Collect Navigation Buttons (Moods & Genres pills)
    const navButtons = children
      .map((c: Record<string, unknown>) =>
        c?.musicNavigationButtonRenderer
          ? parseNavigationButton(c.musicNavigationButtonRenderer)
          : null
      )
      .filter((m: ExploreMoodCategory | null): m is ExploreMoodCategory =>
        Boolean(m)
      );

    if (navButtons.length > 0) {
      for (const m of navButtons) moodsAndGenres.push(m);
      if (shelfTitle) {
        moodGroups.push({ title: shelfTitle, items: navButtons });
      }
      continue;
    }

    // Collect Episodes
    const episodes: ExploreEpisodeItem[] = children
      .map((c: Record<string, unknown>) =>
        c?.musicMultiRowListItemRenderer
          ? parseMultiRowEpisode(c.musicMultiRowListItemRenderer)
          : null
      )
      .filter((e: ExploreEpisodeItem | null): e is ExploreEpisodeItem =>
        Boolean(e)
      );
    if (episodes.length > 0) {
      const cappedEpisodes = episodes.slice(0, view === "podcasts" ? 24 : 18);
      if (popularEpisodes.length === 0) {
        popularEpisodes.push(...cappedEpisodes);
        if (view === "podcasts") continue;
      }
      if (view === "podcasts" && shelfTitle && extraShelves.length < 6) {
        extraShelves.push({
          id: `pod-${sIdx}`,
          title: shelfTitle,
          layout: "carousel",
          items: cappedEpisodes.map((ep: ExploreEpisodeItem) => ({
            kind: "song" as const,
            id: ep.videoId,
            title: ep.title,
            subtitle: ep.subtitle,
            thumbnail: ep.thumbnail,
            track: ep.track,
          })),
        });
      }
      continue;
    }

    // Collect Ranked Tracks or Top Artists (`musicResponsiveListItemRenderer`)
    const rankedTracks: ExploreRankedTrack[] = [];
    const rankedArtists: HomeSectionItem[] = [];
    for (let rIdx = 0; rIdx < children.length; rIdx++) {
      const rr = children[rIdx]?.musicResponsiveListItemRenderer;
      if (!rr) continue;
      const parsed = parseRankedResponsiveRow(rr, rankedTracks.length + 1);
      if (!parsed) continue;
      if ("artist" in parsed) {
        rankedArtists.push({
          kind: "artist",
          id: parsed.artist.browseId,
          title: parsed.artist.name,
          subtitle: parsed.artist.subscribers || "Artist",
          thumbnail: parsed.artist.thumbnail,
          artist: parsed.artist,
        });
      } else {
        rankedTracks.push(parsed);
      }
    }

    if (rankedTracks.length > 0) {
      if (trendingTracks.length === 0) {
        trendingTracks.push(
          ...rankedTracks.slice(0, view === "main" ? 20 : 24)
        );
      } else if (view !== "main" && shelfTitle && extraShelves.length < 6) {
        extraShelves.push({
          id: `exp-tracks-${sIdx}`,
          title: shelfTitle,
          layout: "quick-picks",
          items: rankedTracks.slice(0, 16).map((rt) => ({
            kind: "song" as const,
            id: rt.track.videoId,
            title: rt.track.title,
            subtitle: rt.track.artist,
            thumbnail: rt.track.thumbnail,
            track: rt.track,
          })),
        });
      }
      continue;
    }

    if (rankedArtists.length > 0) {
      if (extraShelves.length < 6) {
        extraShelves.push({
          id: `exp-artists-${sIdx}`,
          title: shelfTitle || "Top artists",
          layout: "carousel",
          items: rankedArtists.slice(0, 18),
        });
      }
      continue;
    }

    // Collect Two-Row Items (Albums & Singles, Music Videos, Playlists, Shows)
    const cardItems: HomeSectionItem[] = [];
    const videoItems: ExploreVideoItem[] = [];
    for (const child of children) {
      if (!child?.musicTwoRowItemRenderer) continue;
      const { item, video } = parseTwoRowExploreCard(
        child.musicTwoRowItemRenderer
      );
      if (video) {
        videoItems.push(video);
      }
      if (item) {
        cardItems.push(item);
      }
    }

    if (
      /album|release/i.test(shelfTitle) &&
      (view === "main" || view === "new_releases") &&
      newAlbumsAndSingles.length === 0
    ) {
      newAlbumsAndSingles.push(...cardItems.slice(0, 24));
      continue;
    }

    if (videoItems.length > 0 && /video/i.test(shelfTitle)) {
      newMusicVideos.push(...videoItems.slice(0, view === "new_releases" ? 24 : 20));
      continue;
    }

    if (cardItems.length > 0 && extraShelves.length < 6) {
      extraShelves.push({
        id: `exp-shelf-${sIdx}`,
        title: shelfTitle || "Featured",
        layout: "carousel",
        items: cardItems.slice(0, view === "main" ? 20 : 16),
      });
    }
  }

  // Enrich Charts view with real Trending chart tracks so Charts page always has playable songs + artists + chart playlists
  if (view === "charts" && trendingTracks.length === 0) {
    const [mainExploreRes, globalSongsRes] = await Promise.allSettled([
      invokeBrowse(yt, "FEmusic_explore"),
      yt.searchSongs("top global hits charts", { limit: 16 }),
    ]);

    if (mainExploreRes.status === "fulfilled") {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const exSlr: any[] =
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (mainExploreRes.value as any)?.contents?.singleColumnBrowseResultsRenderer
          ?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents ?? [];
      for (const holder of exSlr) {
        const rows = holder?.musicCarouselShelfRenderer?.contents;
        if (!Array.isArray(rows)) continue;
        for (const r of rows) {
          if (!r?.musicResponsiveListItemRenderer) continue;
          const parsed = parseRankedResponsiveRow(
            r.musicResponsiveListItemRenderer,
            trendingTracks.length + 1
          );
          if (parsed && !("artist" in parsed)) {
            trendingTracks.push(parsed);
          }
        }
      }
    }

    if (
      trendingTracks.length === 0 &&
      globalSongsRes.status === "fulfilled" &&
      globalSongsRes.value.length > 0
    ) {
      for (const s of globalSongsRes.value) {
        const track = normalizeSong(s);
        if (track) {
          trendingTracks.push({
            rank: String(trendingTracks.length + 1),
            track,
          });
        }
      }
    }
  }

  // Enrich Mood category fallback if InnerTube returns empty shelves for any locale
  if (view === "mood" && extraShelves.length === 0 && customTitle) {
    const [playlistsRes, albumsRes] = await Promise.allSettled([
      yt.searchPlaylists(`${customTitle} music`, { limit: 16 }),
      yt.searchAlbums(`${customTitle} music`, { limit: 12 }),
    ]);
    if (playlistsRes.status === "fulfilled" && playlistsRes.value.length > 0) {
      const items = playlistsRes.value
        .map(normalizePlaylist)
        .filter((p): p is NonNullable<typeof p> => Boolean(p))
        .map((playlist) => ({
          kind: "playlist" as const,
          id: playlist.playlistId,
          title: playlist.title,
          subtitle: playlist.author || "Playlist",
          thumbnail: playlist.thumbnail,
          playlist,
        }));
      if (items.length > 0) {
        extraShelves.push({
          id: "mood-playlists-fallback",
          title: `${customTitle} Playlists`,
          layout: "carousel",
          items,
        });
      }
    }
    if (albumsRes.status === "fulfilled" && albumsRes.value.length > 0) {
      const items = albumsRes.value
        .map(normalizeAlbum)
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .map((album) => ({
          kind: "album" as const,
          id: album.browseId,
          title: album.title,
          subtitle: album.artist,
          thumbnail: album.thumbnail,
          album,
        }));
      if (items.length > 0) {
        extraShelves.push({
          id: "mood-albums-fallback",
          title: `${customTitle} Albums`,
          layout: "carousel",
          items,
        });
      }
    }
  }

  return {
    view,
    title,
    newAlbumsAndSingles,
    moodsAndGenres,
    moodGroups,
    trendingTracks,
    newMusicVideos,
    popularEpisodes,
    extraShelves,
  };
}
