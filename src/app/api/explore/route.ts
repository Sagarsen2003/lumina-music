import { NextRequest, NextResponse } from "next/server";
import type { ExplorePagePayload, ExploreSubView } from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";
import { fetchYtMusicExplorePage } from "@/lib/server/ytmusic-explore";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const EXPLORE_SWR_CACHE = new TtlLruCache<string, ExplorePagePayload>({
  maxEntries: 80,
  defaultTtlMs: 5 * 60 * 1000,
  staleGraceMs: 15 * 60 * 1000,
});

const REVALIDATING = new Set<string>();

function normalizeView(raw: string | null): ExploreSubView {
  if (
    raw === "new_releases" ||
    raw === "charts" ||
    raw === "moods" ||
    raw === "mood" ||
    raw === "podcasts"
  ) {
    return raw;
  }
  return "main";
}

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const requestedView = normalizeView(sp.get("view"));
  const requestedTitle = sp.get("title")?.trim();
  // Already-open tabs and cached Explore feeds still send Charts as a mood.
  const view = requestedView === "mood" && requestedTitle === "Charts" ? "charts" : requestedView;
  const params = view === "mood" ? sp.get("params")?.trim() || undefined : undefined;
  const title = view === "mood" ? requestedTitle || undefined : undefined;
  const force = sp.has("t");

  if (view === "mood" && !params) {
    return NextResponse.json(
      { error: "Missing params for mood view" },
      { status: 400 }
    );
  }

  const cacheKey = `${view}::${params ?? ""}::${title ?? ""}`;

  if (!force) {
    const cached = EXPLORE_SWR_CACHE.getWithStale(cacheKey);
    if (cached) {
      if (cached.isStale && !REVALIDATING.has(cacheKey)) {
        REVALIDATING.add(cacheKey);
        fetchYtMusicExplorePage(view, params, title)
          .then((fresh) => {
            EXPLORE_SWR_CACHE.set(cacheKey, fresh);
          })
          .catch(() => {})
          .finally(() => REVALIDATING.delete(cacheKey));
      }
      return NextResponse.json(cached.value, {
        headers: {
          "Cache-Control": "public, max-age=120, stale-while-revalidate=600",
        },
      });
    }
  }

  try {
    const payload = await fetchYtMusicExplorePage(view, params, title);
    EXPLORE_SWR_CACHE.set(cacheKey, payload);
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "public, max-age=120, stale-while-revalidate=600",
      },
    });
  } catch (error) {
    console.error("[/api/explore] error:", error);
    return NextResponse.json(
      {
        error: "Unable to load YouTube Music Explore feed right now.",
        view,
        title: title || "Explore",
      },
      { status: 502 }
    );
  }
}
