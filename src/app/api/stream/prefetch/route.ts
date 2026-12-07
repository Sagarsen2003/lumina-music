import { NextRequest, NextResponse } from "next/server";
import {
  hasDirectExtractorCapabilities,
  isValidVideoId,
  prefetchAudioStreams,
} from "@/lib/server/stream-extractor";
import {
  forwardPrefetchToBackend,
  getStreamBackendUrl,
} from "@/lib/server/stream-proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { videoIds?: unknown };
    const rawIds = Array.isArray(body?.videoIds) ? body.videoIds : [];
    const validIds = rawIds
      .filter((id): id is string => typeof id === "string" && isValidVideoId(id))
      .slice(0, 8);

    if (validIds.length === 0) {
      return NextResponse.json({ warmed: 0 });
    }

    const streamBackendUrl = getStreamBackendUrl(request);
    if (streamBackendUrl) {
      try {
        const warmed = await forwardPrefetchToBackend(
          streamBackendUrl,
          validIds
        );
        return NextResponse.json({ warmed, proxied: true });
      } catch {
        // Fallback to local warm if backend unreachable
      }
    }

    if (!hasDirectExtractorCapabilities()) {
      return NextResponse.json({ warmed: 0, skipped: true });
    }

    const warmed = await prefetchAudioStreams(validIds);
    return NextResponse.json({ warmed });
  } catch {
    return NextResponse.json({ warmed: 0 }, { status: 200 });
  }
}
