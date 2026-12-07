import { NextRequest, NextResponse } from "next/server";
import type { Track } from "@/types/music";
import {
  getYoutubeOAuthClient,
  mapPlaylistItemToTrack,
  parseIsoDuration,
  pickYoutubeThumbnail,
} from "@/lib/server/youtube-oauth";
import {
  getYtMusic,
  normalizeSong,
  pickBestThumbnail,
} from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let playlistId = "";
  try {
    playlistId = decodeURIComponent(id || "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid playlist id" }, { status: 400 });
  }

  if (!playlistId) {
    return NextResponse.json({ error: "Missing playlist id" }, { status: 400 });
  }

  let youtube: Awaited<ReturnType<typeof getYoutubeOAuthClient>>["youtube"] = null;
  try {
    const authRes = await getYoutubeOAuthClient(request);
    youtube = authRes.youtube;
  } catch {
    youtube = null;
  }

  // 1. Try YouTube Data API v3 with full pagination (supports 100+ songs)
  if (youtube) {
    try {
      const [metaRes] = await Promise.all([
        youtube.playlists.list({
          part: ["snippet", "contentDetails"],
          id: [playlistId],
        }),
      ]);

      const rawItems = [];
      let pageToken: string | undefined;
      for (let page = 0; page < 10; page++) {
        const itemsRes = await youtube.playlistItems.list({
          part: ["snippet", "contentDetails"],
          playlistId,
          maxResults: 50,
          pageToken,
        });
        rawItems.push(...(itemsRes.data.items ?? []));
        pageToken = itemsRes.data.nextPageToken ?? undefined;
        if (!pageToken) break;
      }

      // Batch video duration lookups (50 per request)
      const videoIds = rawItems
        .map((it) => it.contentDetails?.videoId || it.snippet?.resourceId?.videoId)
        .filter((vid): vid is string => Boolean(vid));

      const durationById = new Map<string, number>();
      for (let i = 0; i < videoIds.length; i += 50) {
        const chunk = videoIds.slice(i, i + 50);
        const videosRes = await youtube.videos.list({
          part: ["contentDetails"],
          id: chunk,
        });
        for (const vid of videosRes.data.items ?? []) {
          if (vid.id) {
            durationById.set(vid.id, parseIsoDuration(vid.contentDetails?.duration));
          }
        }
      }

      const tracks: Track[] = rawItems
        .map((item) => mapPlaylistItemToTrack(item, durationById))
        .filter((t): t is Track => Boolean(t));

      const meta = metaRes.data.items?.[0];
      return NextResponse.json({
        id: playlistId,
        playlistId,
        title: meta?.snippet?.title || "Synced Playlist",
        subtitle: meta?.snippet?.channelTitle || "YouTube Music",
        thumbnail:
          pickYoutubeThumbnail(meta?.snippet?.thumbnails) ||
          tracks[0]?.thumbnail ||
          "",
        tracks,
        source: "youtube-oauth",
      });
    } catch (err) {
      console.warn(
        `[/api/sync/playlist/${playlistId}] OAuth fetch failed, trying YTMusic fallback:`,
        err
      );
    }
  }

  // 2. Public fallback via ytmusic-api
  try {
    const yt = await getYtMusic();
    const [metaRes, videosRes] = await Promise.allSettled([
      yt.getPlaylist(playlistId),
      yt.getPlaylistVideos(playlistId),
    ]);

    const meta = metaRes.status === "fulfilled" ? metaRes.value : null;
    const videos = videosRes.status === "fulfilled" ? videosRes.value : [];
    if (!meta && videosRes.status === "rejected") {
      return NextResponse.json(
        { error: "Unable to load synced playlist tracks." },
        { status: 502 }
      );
    }
    const tracks: Track[] = videos
      .map((v) => normalizeSong(v))
      .filter((t): t is Track => Boolean(t));

    return NextResponse.json({
      id: playlistId,
      playlistId,
      title: meta?.name ?? "Playlist",
      subtitle: meta?.artist?.name ?? "YouTube Music",
      thumbnail:
        pickBestThumbnail(meta?.thumbnails, 800) || tracks[0]?.thumbnail || "",
      tracks,
      source: "ytmusic-public",
    });
  } catch (error) {
    console.error(`[/api/sync/playlist/${playlistId}] error:`, error);
    return NextResponse.json(
      { error: "Unable to load synced playlist tracks." },
      { status: 500 }
    );
  }
}
