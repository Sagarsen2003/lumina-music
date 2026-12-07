import { NextRequest, NextResponse } from "next/server";
import {
  getYoutubeOAuthClient,
  isGoogleAuthInvalidError,
  isInsufficientScopeError,
} from "@/lib/server/youtube-oauth";
import { invalidateUserSyncCache } from "@/lib/server/sync-cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const channelId = request.nextUrl.searchParams.get("channelId")?.trim() ?? "";
  if (!channelId) {
    return NextResponse.json({ error: "Missing channelId" }, { status: 400 });
  }

  try {
    const { youtube } = await getYoutubeOAuthClient(request);
    if (!youtube) {
      return NextResponse.json({
        authenticated: false,
        subscribed: false,
        subscriptionId: null,
      });
    }

    const res = await youtube.subscriptions.list({
      part: ["id"],
      mine: true,
      forChannelId: channelId,
      maxResults: 1,
    });
    const item = res.data.items?.[0];
    return NextResponse.json({
      authenticated: true,
      subscribed: Boolean(item?.id),
      subscriptionId: item?.id ?? null,
    });
  } catch (err) {
    console.error("[GET /api/sync/subscribe] error:", err);
    return NextResponse.json({
      authenticated: false,
      subscribed: false,
      subscriptionId: null,
    });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { youtube, userEmail } = await getYoutubeOAuthClient(request);
    if (!youtube) {
      return NextResponse.json(
        { ok: false, error: "Sign in with Google to subscribe to artists." },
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

    const rawChannelId = (rawBody as { channelId?: unknown }).channelId;
    const channelId = typeof rawChannelId === "string" ? rawChannelId.trim() : "";
    if (!channelId) {
      return NextResponse.json(
        { ok: false, error: "Missing channelId" },
        { status: 400 }
      );
    }

    const existing = await youtube.subscriptions.list({
      part: ["id"],
      mine: true,
      forChannelId: channelId,
      maxResults: 1,
    });
    const existingId = existing.data.items?.[0]?.id;
    if (existingId) {
      invalidateUserSyncCache(userEmail);
      return NextResponse.json({
        ok: true,
        subscribed: true,
        subscriptionId: existingId,
      });
    }

    const inserted = await youtube.subscriptions.insert({
      part: ["snippet"],
      requestBody: {
        snippet: {
          resourceId: {
            kind: "youtube#channel",
            channelId,
          },
        },
      },
    });

    invalidateUserSyncCache(userEmail);
    return NextResponse.json({
      ok: true,
      subscribed: true,
      subscriptionId: inserted.data.id ?? null,
    });
  } catch (err) {
    if (isGoogleAuthInvalidError(err)) {
      return NextResponse.json(
        {
          ok: false,
          requiresAuth: true,
          error: "Google session expired. Please sign in again.",
        },
        { status: 401 }
      );
    }
    if (isInsufficientScopeError(err)) {
      return NextResponse.json(
        {
          ok: false,
          readonlyScope: true,
          error:
            "Google account uses youtube.readonly scope; followed artists are saved locally.",
        },
        { status: 403 }
      );
    }
    console.error("[POST /api/sync/subscribe] error:", err);
    return NextResponse.json(
      { ok: false, error: "Unable to subscribe right now." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { youtube, userEmail } = await getYoutubeOAuthClient(request);
    if (!youtube) {
      return NextResponse.json(
        { ok: false, error: "Sign in with Google to manage subscriptions." },
        { status: 401 }
      );
    }

    const { searchParams } = request.nextUrl;
    let subscriptionId = searchParams.get("subscriptionId")?.trim() || null;
    const channelId = searchParams.get("channelId")?.trim() || "";

    if (!subscriptionId && channelId) {
      const existing = await youtube.subscriptions.list({
        part: ["id"],
        mine: true,
        forChannelId: channelId,
        maxResults: 1,
      });
      subscriptionId = existing.data.items?.[0]?.id ?? null;
    }

    if (!subscriptionId) {
      return NextResponse.json({
        ok: true,
        subscribed: false,
        subscriptionId: null,
      });
    }

    await youtube.subscriptions.delete({ id: subscriptionId });
    invalidateUserSyncCache(userEmail);
    return NextResponse.json({
      ok: true,
      subscribed: false,
      subscriptionId: null,
    });
  } catch (err) {
    if (isGoogleAuthInvalidError(err)) {
      return NextResponse.json(
        {
          ok: false,
          requiresAuth: true,
          error: "Google session expired. Please sign in again.",
        },
        { status: 401 }
      );
    }
    if (isInsufficientScopeError(err)) {
      return NextResponse.json(
        {
          ok: false,
          readonlyScope: true,
          error:
            "Google account uses youtube.readonly scope; followed artists are updated locally.",
        },
        { status: 403 }
      );
    }
    console.error("[DELETE /api/sync/subscribe] error:", err);
    return NextResponse.json(
      { ok: false, error: "Unable to unsubscribe right now." },
      { status: 500 }
    );
  }
}
