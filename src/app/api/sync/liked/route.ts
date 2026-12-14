import { NextRequest, NextResponse } from "next/server";
import type { Track } from "@/types/music";
import {
  getYoutubeOAuthClient,
  isGoogleAuthInvalidError,
  mapYoutubeVideoToTrack,
} from "@/lib/server/youtube-oauth";
import {
  LIKED_SYNC_CACHE,
  type CachedLikedSyncPayload,
  makeSyncCacheKey,
} from "@/lib/server/sync-cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REVALIDATING_LIKED = new Set<string>();

async function loadLikedSync(
  request: NextRequest
): Promise<CachedLikedSyncPayload> {
  const { youtube } = await getYoutubeOAuthClient(request);

  const tracks: Track[] = [];
  const seen = new Set<string>();
  let authFailed = false;
  let partial = false;

  if (youtube) {
    try {
      let pageToken: string | undefined;
      for (let page = 0; page < 4; page++) {
        const res = await youtube.videos.list({
          part: ["snippet", "contentDetails"],
          myRating: "like",
          maxResults: 50,
          pageToken,
        });

        for (const video of res.data.items ?? []) {
          const cat = video.snippet?.categoryId;
          const channel = video.snippet?.channelTitle ?? "";
          const title = video.snippet?.title ?? "";
          const looksLikeMusic =
            cat === "10" ||
            /-\s*Topic$|VEVO$/i.test(channel) ||
            /\((?:official\s*(?:music\s*)?video|official\s*audio|lyric|lyrics|audio)\)/i.test(
              title
            );
          if (cat && !looksLikeMusic) {
            continue;
          }
          const track = mapYoutubeVideoToTrack(video);
          if (track && !seen.has(track.videoId)) {
            seen.add(track.videoId);
            tracks.push(track);
          }
        }

        pageToken = res.data.nextPageToken ?? undefined;
        if (!pageToken) break;
      }
    } catch (err) {
      if (isGoogleAuthInvalidError(err)) {
        authFailed = true;
      } else {
        partial = true;
      }
    }
  }

  return {
    partial,
    authenticated: Boolean(youtube) && !authFailed,
    tracks,
  };
}

export async function GET(request: NextRequest) {
  try {
    const fresh = request.nextUrl.searchParams.has("fresh");
    const { youtube, userEmail } = await getYoutubeOAuthClient(request);

    if (!youtube) {
      return NextResponse.json(
        { authenticated: false, tracks: [] },
        { status: 401 }
      );
    }

    const cacheKey = makeSyncCacheKey(userEmail);

    if (!fresh) {
      const cached = LIKED_SYNC_CACHE.getWithStale(cacheKey);
      if (cached) {
        if (cached.isStale && !REVALIDATING_LIKED.has(cacheKey)) {
          REVALIDATING_LIKED.add(cacheKey);
          loadLikedSync(request)
            .then((payload) => {
              if (payload.authenticated && !payload.partial) {
                LIKED_SYNC_CACHE.set(cacheKey, payload);
              }
            })
            .catch(() => {})
            .finally(() => REVALIDATING_LIKED.delete(cacheKey));
        }
        return NextResponse.json({
          ...cached.value,
          cached: true,
        });
      }
    }

    const payload = await loadLikedSync(request);
    if (!payload.authenticated) {
      return NextResponse.json(
        { authenticated: false, tracks: [] },
        { status: 401 }
      );
    }
    if (!payload.partial) LIKED_SYNC_CACHE.set(cacheKey, payload);

    return NextResponse.json({
      ...payload,
      cached: false,
    });
  } catch {
    console.error("[GET /api/sync/liked] request failed");
    return NextResponse.json(
      { authenticated: false, tracks: [] },
      { status: 500 }
    );
  }
}
