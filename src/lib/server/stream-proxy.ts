import { NextRequest, NextResponse } from "next/server";

const PROXY_LOOP_HEADER = "x-lumina-stream-proxy";

/**
 * Returns the configured dedicated audio stream backend base URL
 * (`STREAM_BACKEND_URL`, e.g. a Railway / VPS Node server), or `null`
 * when streaming should run locally inside this server process.
 */
export function getStreamBackendUrl(request: NextRequest): string | null {
  if (request.headers.get(PROXY_LOOP_HEADER) === "1") {
    return null;
  }
  const raw = process.env.STREAM_BACKEND_URL?.trim().replace(/\/+$/, "");
  if (!raw || !/^https?:\/\//i.test(raw)) {
    return null;
  }
  return raw;
}

/**
 * Forwards `/api/stream` (GET/HEAD, Range, or `mode=json`) to the remote
 * stream backend while preserving same-origin delivery for Web Audio DSP.
 */
export async function forwardStreamToBackend(
  backendBaseUrl: string,
  request: NextRequest,
  isHead: boolean
): Promise<NextResponse> {
  const target = new URL(`${backendBaseUrl}/api/stream`);
  request.nextUrl.searchParams.forEach((value, key) => {
    target.searchParams.append(key, value);
  });

  const headers = new Headers();
  headers.set(PROXY_LOOP_HEADER, "1");
  const range = request.headers.get("range");
  if (range) {
    headers.set("Range", range);
  }

  const upstream = await fetch(target.toString(), {
    method: isHead ? "HEAD" : "GET",
    headers,
    signal: request.signal,
    cache: "no-store",
  });

  const responseHeaders = new Headers();
  const forwardHeaderNames = [
    "content-type",
    "content-length",
    "content-range",
    "accept-ranges",
    "cache-control",
    "x-stream-source",
  ];
  for (const name of forwardHeaderNames) {
    const val = upstream.headers.get(name);
    if (val) responseHeaders.set(name, val);
  }

  if (isHead) {
    void upstream.body?.cancel().catch(() => {});
    return new NextResponse(null, {
      status: upstream.status,
      headers: responseHeaders,
    });
  }

  return new NextResponse(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

/**
 * Forwards `/api/stream/prefetch` to the remote stream backend so the remote
 * node warms its own stream cache and initial 256KB audio chunk buffer.
 */
export async function forwardPrefetchToBackend(
  backendBaseUrl: string,
  videoIds: string[]
): Promise<number> {
  const res = await fetch(`${backendBaseUrl}/api/stream/prefetch`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      [PROXY_LOOP_HEADER]: "1",
    },
    body: JSON.stringify({ videoIds }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) return 0;
  const data = (await res.json()) as { warmed?: number };
  return typeof data.warmed === "number" ? data.warmed : 0;
}
