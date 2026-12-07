import { NextRequest, NextResponse } from "next/server";
import { getYoutubeOAuthClient } from "@/lib/server/youtube-oauth";
import {
  getRecordedHistoryBuffer,
  makeLiveScopeKey,
} from "@/lib/server/ytmusic-live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { userEmail } = await getYoutubeOAuthClient(request);
  const serverTime = Date.now();

  if (!userEmail) {
    return NextResponse.json(
      {
        ok: true,
        connected: false,
        ytmConnected: false,
        authenticated: false,
        items: [],
        serverTime,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const scopeKey = makeLiveScopeKey(userEmail);
  const items = getRecordedHistoryBuffer([scopeKey]).slice(0, 36);

  return NextResponse.json(
    {
      ok: true,
      connected: true,
      ytmConnected: false,
      authenticated: true,
      items,
      serverTime,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
