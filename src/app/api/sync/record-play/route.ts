import { NextRequest, NextResponse } from "next/server";
import type { LiveHistoryEntry, LiveHistoryItemKind } from "@/types/music";
import { invalidateUserSyncCache } from "@/lib/server/sync-cache";
import { getYoutubeOAuthClient } from "@/lib/server/youtube-oauth";
import {
  makeLiveScopeKey,
  normalizeHistoryKey,
  pushRecordedHistoryBuffer,
} from "@/lib/server/ytmusic-live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface RecordPlayRequestBody {
  kind?: LiveHistoryItemKind;
  id?: string;
  title?: string;
  subtitle?: string;
  thumbnail?: string;
  explicit?: boolean;
  track?: LiveHistoryEntry["track"];
  album?: LiveHistoryEntry["album"];
  playlist?: LiveHistoryEntry["playlist"];
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export async function POST(request: NextRequest) {
  try {
    const { userEmail } = await getYoutubeOAuthClient(request);

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid JSON payload" },
        { status: 400 }
      );
    }

    if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
      return NextResponse.json(
        { ok: false, error: "JSON payload must be an object" },
        { status: 400 }
      );
    }

    const body = rawBody as RecordPlayRequestBody;
    const kind: LiveHistoryItemKind =
      body.kind === "album" ||
      body.kind === "playlist" ||
      body.kind === "synced-playlist"
        ? body.kind
        : "song";
    const trackObj =
      body.track && typeof body.track === "object" ? body.track : undefined;
    const id = cleanString(body.id) || cleanString(trackObj?.videoId);
    if (!id) {
      return NextResponse.json(
        { ok: false, error: "Missing playback item id" },
        { status: 400 }
      );
    }

    const timestamp = Date.now();
    const entry: LiveHistoryEntry = {
      key: normalizeHistoryKey(kind, id),
      kind,
      id,
      title:
        cleanString(body.title) || cleanString(trackObj?.title) || "Untitled",
      subtitle:
        cleanString(body.subtitle) ||
        cleanString(trackObj?.artist) ||
        "YouTube Music",
      thumbnail:
        cleanString(body.thumbnail) || cleanString(trackObj?.thumbnail) || "",
      explicit: Boolean(body.explicit || trackObj?.explicit),
      timestamp,
      source: "local",
      track: trackObj,
      album: body.album && typeof body.album === "object" ? body.album : undefined,
      playlist:
        body.playlist && typeof body.playlist === "object"
          ? body.playlist
          : undefined,
    };

    if (userEmail) {
      pushRecordedHistoryBuffer([makeLiveScopeKey(userEmail)], entry);
      invalidateUserSyncCache(userEmail);
    }

    return NextResponse.json({
      ok: true,
      key: entry.key,
      timestamp,
      scopeConnected: Boolean(userEmail),
      recordedToYtMusic: false,
    });
  } catch (err) {
    console.error("[POST /api/sync/record-play] error:", err);
    return NextResponse.json(
      { ok: false, error: "Unable to record playback activity" },
      { status: 500 }
    );
  }
}
