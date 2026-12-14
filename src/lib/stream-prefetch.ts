import { isNativeTrack } from "./collection";

const warmedIds = new Set<string>();

export interface StreamCapabilities {
  directStreamAvailable: boolean;
  hasBackendUrl?: boolean;
}

let capabilitiesPromise: Promise<StreamCapabilities> | null = null;
let cachedCapabilities: StreamCapabilities | null = null;

/**
 * Fetches once per session whether server-side audio extraction (`yt-dlp` or `STREAM_BACKEND_URL`)
 * is available so serverless deployments can switch seamlessly to client fallback without 502 stalls.
 */
export function getStreamCapabilities(): Promise<StreamCapabilities> {
  if (typeof window === "undefined") {
    return Promise.resolve({ directStreamAvailable: true });
  }
  if (cachedCapabilities) {
    return Promise.resolve(cachedCapabilities);
  }
  if (!capabilitiesPromise) {
    capabilitiesPromise = fetch("/api/stream?mode=capabilities", {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!res.ok) return { directStreamAvailable: true };
        const data = (await res.json()) as Partial<StreamCapabilities>;
        return {
          directStreamAvailable:
            typeof data.directStreamAvailable === "boolean"
              ? data.directStreamAvailable
              : true,
          hasBackendUrl: Boolean(data.hasBackendUrl),
        };
      })
      .catch(() => ({ directStreamAvailable: true }))
      .then((resolved) => {
        cachedCapabilities = resolved;
        return resolved;
      });
  }
  return capabilitiesPromise;
}

/**
 * Warms a single track's direct audio URL into the server's 4h LRU cache
 * on hover / pointerdown so clicking plays instantaneously.
 */
export function warmStreamUrl(videoId: string): void {
  if (!videoId || isNativeTrack(videoId) || warmedIds.has(videoId)) return;
  if (cachedCapabilities && !cachedCapabilities.directStreamAvailable) return;
  warmedIds.add(videoId);
  if (warmedIds.size > 400) warmedIds.clear();

  void getStreamCapabilities().then((caps) => {
    if (!caps.directStreamAvailable) return;
    fetch(`/api/stream?videoId=${encodeURIComponent(videoId)}&mode=json`).catch(
      () => {
        warmedIds.delete(videoId);
      }
    );
  });
}

/**
 * Batch pre-warms visible tracks on Home, Search, and Playlist shelves.
 */
export function warmStreamBatch(videoIds: string[]): void {
  if (cachedCapabilities && !cachedCapabilities.directStreamAvailable) return;
  const uncached = Array.from(new Set(videoIds))
    .filter((id) => Boolean(id) && !isNativeTrack(id) && !warmedIds.has(id))
    .slice(0, 2);

  if (uncached.length === 0) return;
  for (const id of uncached) warmedIds.add(id);

  void getStreamCapabilities().then((caps) => {
    if (!caps.directStreamAvailable) return;
    fetch("/api/stream/prefetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoIds: uncached }),
    }).catch(() => {});
  });
}
