import { NextRequest, NextResponse } from "next/server";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";
import { getYoutubeOAuthClient } from "@/lib/server/youtube-oauth";
import {
  getYtMusic,
  normalizeAlbum,
  normalizeArtist,
  normalizePlaylist,
  normalizeSong,
  pickBestThumbnail,
} from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface PublicArtistCatalog {
  type: "artist";
  id: string;
  title: string;
  subtitle: string;
  thumbnail: string;
  bannerUrl: string;
  subscriberCountLabel: string | null;
  tracks: Track[];
  albums: AlbumSummary[];
  singles: AlbumSummary[];
  similarArtists: ArtistSummary[];
  featuredOn: PlaylistSummary[];
}

const ARTIST_CACHE = new TtlLruCache<string, PublicArtistCatalog>({
  maxEntries: 150,
  defaultTtlMs: 10 * 60 * 1000,
  staleGraceMs: 20 * 60 * 1000,
});

const LOOKUP_ID_CACHE = new TtlLruCache<string, string>({
  maxEntries: 200,
  defaultTtlMs: 30 * 60 * 1000,
});

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T
): Promise<T> {
  return Promise.race([
    promise.catch(() => fallback),
    new Promise<T>((resolve) => setTimeout(() => resolve(fallback), ms)),
  ]);
}

function pickArtistBannerUrl(
  thumbnails: Array<{ url: string; width: number; height: number }> | undefined,
  fallbackThumb: string
): string {
  if (!thumbnails || thumbnails.length === 0) return fallbackThumb;
  const sorted = [...thumbnails].sort(
    (a, b) => (b.width ?? 0) - (a.width ?? 0)
  );
  const widest = sorted[0];
  if (!widest?.url) return fallbackThumb;

  if (widest.url.includes("lh3.googleusercontent.com")) {
    const w = widest.width ?? 0;
    const h = widest.height ?? 0;
    if (w >= 720) {
      return widest.url;
    }
    if (w > 0 && h > 0) {
      const targetW = 1280;
      const targetH = Math.max(480, Math.round((h / w) * targetW));
      return widest.url.replace(
        /=w\d+-h\d+[^&\s]*/i,
        `=w${targetW}-h${targetH}-l90-rj`
      );
    }
  }
  return widest.url;
}

function formatCompactCount(rawCount: string | null | undefined): string | null {
  if (!rawCount) return null;
  const num = Number(rawCount);
  if (!Number.isFinite(num) || num <= 0) return null;
  return new Intl.NumberFormat("en", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(num);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let rawId = "";
  try {
    rawId = decodeURIComponent(id || "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid artist id" }, { status: 400 });
  }

  if (!rawId) {
    return NextResponse.json({ error: "Missing artist id" }, { status: 400 });
  }

  try {
    const [{ youtube }, yt] = await Promise.all([
      getYoutubeOAuthClient(request),
      getYtMusic(),
    ]);

    let resolvedId = rawId;
    if (rawId.startsWith("lookup:")) {
      const lookupName = rawId.slice("lookup:".length).trim();
      const cachedId = LOOKUP_ID_CACHE.get(lookupName.toLowerCase());
      if (cachedId) {
        resolvedId = cachedId;
      } else if (lookupName) {
        const foundArtists = await yt.searchArtists(lookupName).catch(() => []);
        const firstId = foundArtists[0]?.artistId;
        if (firstId) {
          resolvedId = firstId;
          LOOKUP_ID_CACHE.set(lookupName.toLowerCase(), firstId);
        } else {
          const foundSongs = await yt.searchSongs(lookupName).catch(() => []);
          const songArtistId =
            foundSongs[0]?.artist?.artistId ||
            foundSongs[0]?.artists?.[0]?.artistId;
          if (songArtistId) {
            resolvedId = songArtistId;
            LOOKUP_ID_CACHE.set(lookupName.toLowerCase(), songArtistId);
          }
        }
      }
    }

    if (!resolvedId || resolvedId.startsWith("lookup:")) {
      return NextResponse.json(
        { error: "Artist profile not found" },
        { status: 404 }
      );
    }

    const subStatusPromise = withTimeout(
      youtube
        ? youtube.subscriptions
            .list({
              part: ["id"],
              mine: true,
              forChannelId: resolvedId,
              maxResults: 1,
            })
            .then((r) => ({
              subscribed: Boolean(r.data.items?.[0]?.id),
              subscriptionId: r.data.items?.[0]?.id ?? null,
            }))
            .catch(() => ({ subscribed: false, subscriptionId: null }))
        : Promise.resolve({ subscribed: false, subscriptionId: null }),
      1400,
      { subscribed: false, subscriptionId: null }
    );

    const cachedCatalog = ARTIST_CACHE.get(resolvedId);
    if (cachedCatalog) {
      const subStatus = await subStatusPromise;
      return NextResponse.json({
        ...cachedCatalog,
        isSubscribed: subStatus.subscribed,
        subscriptionId: subStatus.subscriptionId,
      });
    }

    const channelStatsPromise = withTimeout(
      youtube
        ? youtube.channels
            .list({
              part: ["statistics"],
              id: [resolvedId],
            })
            .then((r) =>
              formatCompactCount(r.data.items?.[0]?.statistics?.subscriberCount)
            )
            .catch(() => null)
        : Promise.resolve(null),
      1400,
      null
    );

    const [
      artistRes,
      songsRes,
      albumsRes,
      subStatus,
      subscriberCountLabel,
    ] = await Promise.all([
      yt.getArtist(resolvedId).then(
        (v) => ({ ok: true as const, value: v }),
        () => ({ ok: false as const, value: null })
      ),
      withTimeout(
        yt.getArtistSongs(resolvedId).then(
          (v) => ({ ok: true as const, value: v }),
          () => ({ ok: false as const, value: [] })
        ),
        1600,
        { ok: false as const, value: [] }
      ),
      withTimeout(
        yt.getArtistAlbums(resolvedId).then(
          (v) => ({ ok: true as const, value: v }),
          () => ({ ok: false as const, value: [] })
        ),
        1600,
        { ok: false as const, value: [] }
      ),
      subStatusPromise,
      channelStatsPromise,
    ]);

    const artist = artistRes.ok ? artistRes.value : null;
    const songsRaw =
      songsRes.ok && songsRes.value.length > 0
        ? songsRes.value
        : artist?.topSongs ?? [];
    const albumsRaw =
      albumsRes.ok && albumsRes.value.length > 0
        ? albumsRes.value
        : artist?.topAlbums ?? [];

    const tracks: Track[] = songsRaw
      .map((s) => normalizeSong(s))
      .filter((t): t is Track => Boolean(t));
    const albums: AlbumSummary[] = albumsRaw
      .map((a) => normalizeAlbum(a))
      .filter((a): a is AlbumSummary => Boolean(a));
    const singles: AlbumSummary[] = (artist?.topSingles ?? [])
      .map((s) => normalizeAlbum(s))
      .filter((a): a is AlbumSummary => Boolean(a));
    const similarArtists: ArtistSummary[] = (artist?.similarArtists ?? [])
      .map((sa) => normalizeArtist(sa))
      .filter((sa): sa is ArtistSummary => Boolean(sa));
    const featuredOn: PlaylistSummary[] = (artist?.featuredOn ?? [])
      .map((pl) => normalizePlaylist(pl))
      .filter((pl): pl is PlaylistSummary => Boolean(pl));

    const squareThumb =
      pickBestThumbnail(artist?.thumbnails, 800) ||
      tracks[0]?.thumbnailHigh ||
      tracks[0]?.thumbnail ||
      "";
    const bannerUrl = pickArtistBannerUrl(artist?.thumbnails, squareThumb);

    const catalog: PublicArtistCatalog = {
      type: "artist",
      id: resolvedId,
      title: artist?.name ?? "Artist",
      subtitle: subscriberCountLabel
        ? `${subscriberCountLabel} subscribers`
        : "YouTube Music Artist",
      thumbnail: squareThumb,
      bannerUrl,
      subscriberCountLabel,
      tracks,
      albums,
      singles,
      similarArtists,
      featuredOn,
    };

    if (
      tracks.length > 0 ||
      albums.length > 0 ||
      singles.length > 0 ||
      Boolean(artist?.name)
    ) {
      ARTIST_CACHE.set(resolvedId, catalog);
    }
    return NextResponse.json({
      ...catalog,
      isSubscribed: subStatus.subscribed,
      subscriptionId: subStatus.subscriptionId,
    });
  } catch (error) {
    console.error(`[/api/artist/${rawId}] error:`, error);
    return NextResponse.json(
      { error: "Unable to load artist profile." },
      { status: 500 }
    );
  }
}
