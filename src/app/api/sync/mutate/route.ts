import { NextRequest, NextResponse } from "next/server";
import {
  getYoutubeOAuthClient,
  isGoogleAuthInvalidError,
  isInsufficientScopeError,
  mapYoutubePlaylist,
} from "@/lib/server/youtube-oauth";
import { invalidateUserSyncCache } from "@/lib/server/sync-cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type MutateBody =
  | { action: "like" | "unlike"; videoId: string }
  | { action: "addToPlaylist"; playlistId: string; videoId: string }
  | {
      action: "removeFromPlaylist";
      playlistId: string;
      videoId: string;
      playlistItemId?: string;
    }
  | { action: "createPlaylist"; title: string; description?: string };

function cleanStr(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: NextRequest) {
  try {
    const { youtube, userEmail } = await getYoutubeOAuthClient(request);

    if (!youtube) {
      return NextResponse.json(
        { ok: false, error: "Not signed in with Google" },
        { status: 401 }
      );
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON body" },
        { status: 400 }
      );
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { ok: false, error: "JSON body must be an object" },
        { status: 400 }
      );
    }

    const body = rawBody as Partial<MutateBody>;

    if (body.action === "like" || body.action === "unlike") {
      const videoId = cleanStr(body.videoId);
      if (!videoId) {
        return NextResponse.json(
          { ok: false, error: "Missing videoId" },
          { status: 400 }
        );
      }
      await youtube.videos.rate({
        id: videoId,
        rating: body.action === "like" ? "like" : "none",
      });
      invalidateUserSyncCache(userEmail);
      return NextResponse.json({
        ok: true,
        action: body.action,
        videoId,
      });
    }

    if (body.action === "addToPlaylist") {
      const playlistId = cleanStr(body.playlistId);
      const videoId = cleanStr(body.videoId);
      if (!playlistId || !videoId) {
        return NextResponse.json(
          { ok: false, error: "Missing playlistId or videoId" },
          { status: 400 }
        );
      }
      const inserted = await youtube.playlistItems.insert({
        part: ["snippet"],
        requestBody: {
          snippet: {
            playlistId,
            resourceId: {
              kind: "youtube#video",
              videoId,
            },
          },
        },
      });
      invalidateUserSyncCache(userEmail);
      return NextResponse.json({
        ok: true,
        action: "addToPlaylist",
        itemId: inserted.data.id,
      });
    }

    if (body.action === "removeFromPlaylist") {
      let targetItemId = cleanStr(body.playlistItemId) || undefined;
      const playlistId = cleanStr(body.playlistId);
      const videoId = cleanStr(body.videoId);
      if (!targetItemId && playlistId && videoId) {
        const listRes = await youtube.playlistItems.list({
          part: ["id", "contentDetails"],
          playlistId,
          videoId,
          maxResults: 5,
        });
        targetItemId = listRes.data.items?.[0]?.id ?? undefined;
      }
      if (!targetItemId) {
        return NextResponse.json(
          { ok: false, error: "Playlist item not found" },
          { status: 404 }
        );
      }
      await youtube.playlistItems.delete({ id: targetItemId });
      invalidateUserSyncCache(userEmail);
      return NextResponse.json({
        ok: true,
        action: "removeFromPlaylist",
        itemId: targetItemId,
      });
    }

    if (body.action === "createPlaylist") {
      const title = cleanStr(body.title);
      if (!title) {
        return NextResponse.json(
          { ok: false, error: "Missing playlist title" },
          { status: 400 }
        );
      }
      const created = await youtube.playlists.insert({
        part: ["snippet", "status"],
        requestBody: {
          snippet: {
            title,
            description: cleanStr(body.description),
          },
          status: {
            privacyStatus: "private",
          },
        },
      });
      invalidateUserSyncCache(userEmail);
      return NextResponse.json({
        ok: true,
        action: "createPlaylist",
        playlist: mapYoutubePlaylist(created.data),
      });
    }

    return NextResponse.json(
      { ok: false, error: "Unsupported mutation action" },
      { status: 400 }
    );
  } catch (error) {
    if (isGoogleAuthInvalidError(error)) {
      return NextResponse.json(
        {
          ok: false,
          requiresAuth: true,
          error: "Google session expired. Sign in again to sync changes.",
        },
        { status: 401 }
      );
    }
    if (isInsufficientScopeError(error)) {
      return NextResponse.json(
        {
          ok: false,
          readonlyScope: true,
          error:
            "Google account uses youtube.readonly scope; change saved locally.",
        },
        { status: 403 }
      );
    }
    console.error("[/api/sync/mutate] error:", error);
    const message =
      error instanceof Error ? error.message : "YouTube mutation failed";
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
