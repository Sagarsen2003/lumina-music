import { isNativeTrack } from "./collection";

const warmedIds = new Set<string>();

export interface StreamCapabilities {
  directStreamAvailable: boolean;
  hasBackendUrl?: boolean;
  catalogIds?: string[];
}

let capabilitiesPromise: Promise<StreamCapabilities> | null = null;
let cachedCapabilities: StreamCapabilities | null = null;

// Unknown capabilities should never block a first play before discovery completes.
let recordings: Set<string> | null = null;
export function hasStream(id: string) {
  return isNativeTrack(id) || !recordings || recordings.has(id);
}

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
          catalogIds: Array.isArray(data.catalogIds) ? data.catalogIds : undefined,
        };
      })
      .catch(() => ({ directStreamAvailable: true }))
      .then((resolved) => {
        cachedCapabilities = resolved;
        if (!cachedCapabilities.hasBackendUrl && (cachedCapabilities.catalogIds || !cachedCapabilities.directStreamAvailable)) {
          recordings = new Set(cachedCapabilities.catalogIds);
        }
        return resolved;
      });
  }
  return capabilitiesPromise;
}

// Request metadata only for recordings the server can resolve.
export function warmStreamUrl(videoId: string): void {
  if (!videoId || isNativeTrack(videoId) || warmedIds.has(videoId)) return;
  if (cachedCapabilities && !cachedCapabilities.directStreamAvailable) return;
  warmedIds.add(videoId);
  if (warmedIds.size > 400) warmedIds.clear();

  void getStreamCapabilities().then((caps) => {
    if (!caps.directStreamAvailable || !hasStream(videoId)) return;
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
    const candidates = uncached.filter(hasStream);
    if (!candidates.length) return;
    fetch("/api/stream/prefetch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoIds: candidates }),
    }).catch(() => {});
  });
}
