import { NextRequest, NextResponse } from "next/server";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";
import {
  getYoutubeOAuthClient,
  isGoogleAuthInvalidError,
  mapPlaylistItemToTrack,
  mapYoutubePlaylist,
  parseIsoDuration,
} from "@/lib/server/youtube-oauth";
import {
  PLAYLISTS_SYNC_CACHE,
  type CachedPlaylistsSyncPayload,
  makeSyncCacheKey,
} from "@/lib/server/sync-cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REVALIDATING_PLAYLISTS = new Set<string>();

async function loadPlaylistsSync(
  request: NextRequest
): Promise<{ payload: CachedPlaylistsSyncPayload; authError?: string }> {
  const { youtube, authError } = await getYoutubeOAuthClient(request);
  let resolvedAuthError = authError;
  let partial = false;

  const playlists: PlaylistSummary[] = [];
  const personalMixes: PlaylistSummary[] = [];
  const playlistSeeds: Track[] = [];
  const savedAlbums: AlbumSummary[] = [];
  const subscribedArtists: ArtistSummary[] = [];

  const tasks: Promise<void>[] = [];

  if (youtube) {
    tasks.push(
      (async () => {
        try {
          let pageToken: string | undefined;
          for (let page = 0; page < 3; page++) {
            const res = await youtube.playlists.list({
              part: ["snippet", "contentDetails"],
              mine: true,
              maxResults: 50,
              pageToken,
            });
            for (const item of res.data.items ?? []) {
              const mapped = mapYoutubePlaylist(item);
              if (mapped) playlists.push(mapped);
            }
            pageToken = res.data.nextPageToken ?? undefined;
            if (!pageToken) break;
          }

          // Pull seed tracks from the user's top playlists so Home & Speed Dial
          // personalize immediately on first Google sign-in.
          if (playlists.length > 0) {
            const seedPlaylists = playlists
              .filter((p) => (p.trackCount ?? 1) > 0)
              .slice(0, 2);
            const itemResults = await Promise.allSettled(
              seedPlaylists.map((pl) =>
                youtube.playlistItems.list({
                  part: ["snippet", "contentDetails"],
                  playlistId: pl.playlistId,
                  maxResults: 15,
                })
              )
            );
            const rawPlaylistItems = itemResults.flatMap((r) =>
              r.status === "fulfilled" ? (r.value.data.items ?? []) : []
            );
            const vidIds = rawPlaylistItems
              .map(
                (it) =>
                  it.contentDetails?.videoId || it.snippet?.resourceId?.videoId
              )
              .filter((vid): vid is string => Boolean(vid));
            const durMap = new Map<string, number>();
            if (vidIds.length > 0) {
              const vidsRes = await youtube.videos
                .list({
                  part: ["contentDetails"],
                  id: vidIds.slice(0, 50),
                })
                .catch(() => null);
              for (const v of vidsRes?.data.items ?? []) {
                if (v.id) {
                  durMap.set(v.id, parseIsoDuration(v.contentDetails?.duration));
                }
              }
            }
            const seenSeedIds = new Set(playlistSeeds.map((t) => t.videoId));
            for (const rawIt of rawPlaylistItems) {
              const tr = mapPlaylistItemToTrack(rawIt, durMap);
              if (tr && !seenSeedIds.has(tr.videoId)) {
                seenSeedIds.add(tr.videoId);
                playlistSeeds.push(tr);
              }
            }
          }
        } catch (err) {
          partial = true;
          if (isGoogleAuthInvalidError(err)) {
            resolvedAuthError = "InvalidCredentials";
          }
        }
      })()
    );

    tasks.push(
      (async () => {
        try {
          let pageToken: string | undefined;
          for (let page = 0; page < 5; page++) {
            const subRes = await youtube.subscriptions.list({
              part: ["snippet"],
              mine: true,
              pageToken,
              maxResults: 50,
            });
            for (const sub of subRes.data.items ?? []) {
              const channelId = sub.snippet?.resourceId?.channelId;
              if (!channelId) continue;
              subscribedArtists.push({
                browseId: channelId,
                name: sub.snippet?.title || "Artist",
                thumbnail:
                  sub.snippet?.thumbnails?.high?.url ||
                  sub.snippet?.thumbnails?.medium?.url ||
                  sub.snippet?.thumbnails?.default?.url ||
                  "",
              });
            }
            pageToken = subRes.data.nextPageToken ?? undefined;
            if (!pageToken) break;
          }
        } catch (err) {
          if (isGoogleAuthInvalidError(err)) {
            resolvedAuthError = "InvalidCredentials";
          }
          partial = true;
        }
      })()
    );
  }

  await Promise.all(tasks);

  return {
    payload: {
      partial,
      authenticated: Boolean(youtube) && !resolvedAuthError,
      ytmConnected: false,
      playlists,
      personalMixes,
      playlistSeeds,
      savedAlbums,
      subscribedArtists,
    },
    authError: resolvedAuthError,
  };
}

export async function GET(request: NextRequest) {
  try {
    const fresh = request.nextUrl.searchParams.has("fresh");
    const { userEmail, authError } = await getYoutubeOAuthClient(request);

    if (!userEmail) {
      return NextResponse.json({
        authenticated: false,
        ytmConnected: false,
        authError: authError ?? null,
        playlists: [],
        personalMixes: [],
        playlistSeeds: [],
        savedAlbums: [],
        subscribedArtists: [],
      });
    }

    const cacheKey = makeSyncCacheKey(userEmail);

    if (!fresh) {
      const cached = PLAYLISTS_SYNC_CACHE.getWithStale(cacheKey);
      if (cached) {
        if (cached.isStale && !REVALIDATING_PLAYLISTS.has(cacheKey)) {
          REVALIDATING_PLAYLISTS.add(cacheKey);
          loadPlaylistsSync(request)
            .then(({ payload, authError: bgAuthError }) => {
              if (payload.authenticated && !payload.partial && !bgAuthError) {
                PLAYLISTS_SYNC_CACHE.set(cacheKey, payload);
              }
            })
            .catch(() => {})
            .finally(() => REVALIDATING_PLAYLISTS.delete(cacheKey));
        }
        return NextResponse.json({
          ...cached.value,
          authError: authError ?? null,
          cached: true,
        });
      }
    }

    const { payload, authError: freshAuthError } = await loadPlaylistsSync(request);
    if (payload.authenticated && !payload.partial && !freshAuthError) {
      PLAYLISTS_SYNC_CACHE.set(cacheKey, payload);
    }
    return NextResponse.json({
      ...payload,
      authError: freshAuthError ?? null,
      cached: false,
    });
  } catch {
    console.error("[GET /api/sync/playlists] request failed");
    return NextResponse.json(
      {
        authenticated: false,
        ytmConnected: false,
        authError: "SyncError",
        playlists: [],
        personalMixes: [],
        playlistSeeds: [],
        savedAlbums: [],
        subscribedArtists: [],
      },
      { status: 500 }
    );
  }
}
