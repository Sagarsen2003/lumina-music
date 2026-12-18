import { inCollection } from "@/lib/collection";
import { NextRequest, NextResponse } from "next/server";
import {
  getCachedHeadChunk,
  hasDirectExtractorCapabilities,
  invalidateStreamCache,
  isValidVideoId,
  resolveAudioStream,
  type ResolvedStream,
  type StreamSource,
} from "@/lib/server/stream-extractor";
import {
  forwardStreamToBackend,
  getStreamBackendUrl,
} from "@/lib/server/stream-proxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function fetchUpstreamStream(
  resolved: ResolvedStream,
  rangeHeader: string | null,
  signal: AbortSignal
): Promise<Response> {
  const headers: Record<string, string> = {
    ...resolved.headers,
  };
  if (rangeHeader) {
    headers["Range"] = rangeHeader;
  }

  return fetch(resolved.url, {
    method: "GET",
    headers,
    signal,
    cache: "no-store",
  });
}

async function handleStreamRequest(
  request: NextRequest,
  isHead: boolean
): Promise<NextResponse> {
  const { searchParams } = request.nextUrl;
  const videoId = searchParams.get("videoId")?.trim() ?? "";
  const refresh = searchParams.get("refresh") === "1";
  const mode = searchParams.get("mode");
  const streamBackendUrl = getStreamBackendUrl(request);

  if (mode === "capabilities") {
    return NextResponse.json(
      {
        collectionStreamAvailable: true,
        directStreamAvailable: Boolean(
          streamBackendUrl || hasDirectExtractorCapabilities()
        ),
        hasBackendUrl: Boolean(streamBackendUrl),
      },
      {
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  }

  // Only manifest entries can resolve to a same-origin file. Let the CDN handle
  // byte ranges, HEAD, and full downloads without buffering audio in a function.
  if (inCollection(videoId)) {
    const path = "/audio/" + videoId.slice("lumina-".length) + ".mp3";
    return new NextResponse(null, { status: 307, headers: { Location: path } });
  }

  if ((videoId.startsWith("lumina-") && videoId.length !== 11) || !isValidVideoId(videoId)) {
    return NextResponse.json(
      { error: "Missing or invalid videoId parameter" },
      { status: 400 }
    );
  }

  if (streamBackendUrl) {
    try {
      return await forwardStreamToBackend(streamBackendUrl, request, isHead);
    } catch (proxyError) {
      if (proxyError instanceof Error && proxyError.name === "AbortError") {
        return new NextResponse(null, { status: 499 });
      }
      console.warn(
        "[/api/stream] Remote STREAM_BACKEND_URL failed, falling back locally:",
        proxyError
      );
    }
  }

  try {
    const rangeHeader = request.headers.get("range");

    // Ultra-fast RAM path (<2ms): serve pre-warmed initial 256KB chunk when browser opens stream
    if (
      !refresh &&
      mode !== "json" &&
      (isHead || rangeHeader === "bytes=0-" || rangeHeader === "bytes=0-1")
    ) {
      const head = getCachedHeadChunk(videoId);
      if (head) {
        if (isHead) {
          return new NextResponse(null, {
            status: 200,
            headers: {
              "Content-Type": head.contentType,
              "Content-Length": String(head.totalSize),
              "Accept-Ranges": "bytes",
              "Cache-Control": "no-store, must-revalidate",
              "X-Stream-Source": "ram-head-cache",
            },
          });
        }

        const endByte =
          rangeHeader === "bytes=0-1"
            ? Math.min(1, head.data.byteLength - 1)
            : head.data.byteLength - 1;
        const slice =
          rangeHeader === "bytes=0-1" ? head.data.subarray(0, 2) : head.data;

        return new NextResponse(Buffer.from(slice), {
          status: 206,
          headers: {
            "Content-Type": head.contentType,
            "Content-Length": String(slice.byteLength),
            "Content-Range": `bytes 0-${endByte}/${head.totalSize}`,
            "Accept-Ranges": "bytes",
            "Cache-Control": "no-store, must-revalidate",
            "X-Stream-Source": "ram-head-cache",
          },
        });
      }
    }

    let resolved = await resolveAudioStream(videoId, refresh);

    if (mode === "json") {
      return NextResponse.json(
        {
          videoId: resolved.videoId,
          mimeType: resolved.mimeType,
          ext: resolved.ext,
          bitrate: resolved.bitrate ?? null,
          filesize: resolved.filesize ?? null,
          expiresAt: resolved.expiresAt,
          source: resolved.source,
        },
        {
          headers: {
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const effectiveRange = isHead ? "bytes=0-0" : rangeHeader;
    let upstreamRes = await fetchUpstreamStream(
      resolved,
      effectiveRange,
      request.signal
    );

    // If upstream rejects cached/source URL (403/410), invalidate and fail over to alternate extractor
    if (upstreamRes.status === 403 || upstreamRes.status === 410) {
      const failedSources = new Set<StreamSource>([resolved.source]);
      invalidateStreamCache(videoId);
      resolved = await resolveAudioStream(videoId, true, failedSources);
      upstreamRes = await fetchUpstreamStream(
        resolved,
        effectiveRange,
        request.signal
      );
    }

    if (!upstreamRes.ok && upstreamRes.status !== 206) {
      return NextResponse.json(
        { error: `Upstream audio returned HTTP ${upstreamRes.status}` },
        { status: 502 }
      );
    }

    const responseHeaders = new Headers();
    const contentType =
      upstreamRes.headers.get("content-type") || resolved.mimeType;
    responseHeaders.set("Content-Type", contentType);
    responseHeaders.set("Accept-Ranges", "bytes");
    responseHeaders.set("Cache-Control", "no-store, must-revalidate");
    responseHeaders.set("X-Stream-Source", resolved.source);

    if (isHead) {
      const cr = upstreamRes.headers.get("content-range") || "";
      const totalMatch = /\/(\d+)$/.exec(cr);
      const totalLen =
        totalMatch?.[1] ||
        (resolved.filesize ? String(resolved.filesize) : null);
      if (totalLen) {
        responseHeaders.set("Content-Length", totalLen);
      }
      void upstreamRes.body?.cancel().catch(() => {});
      return new NextResponse(null, {
        status: 200,
        headers: responseHeaders,
      });
    }

    const contentLength = upstreamRes.headers.get("content-length");
    if (contentLength) {
      responseHeaders.set("Content-Length", contentLength);
    }
    const contentRange = upstreamRes.headers.get("content-range");
    if (contentRange) {
      responseHeaders.set("Content-Range", contentRange);
    }

    return new NextResponse(upstreamRes.body, {
      status: upstreamRes.status,
      headers: responseHeaders,
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return new NextResponse(null, { status: 499 });
    }
    const message =
      error instanceof Error ? error.message : "Failed to extract audio stream";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(request: NextRequest) {
  return handleStreamRequest(request, false);
}

export async function HEAD(request: NextRequest) {
  return handleStreamRequest(request, true);
}
