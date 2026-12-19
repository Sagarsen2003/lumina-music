import { NextRequest, NextResponse } from "next/server";
import { Vibrant } from "node-vibrant/node";
import type { PaletteColors } from "@/types/music";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_IMAGE_HOSTS = new Set([
  "lh3.googleusercontent.com",
  "i.ytimg.com",
  "yt3.ggpht.com",
  "yt3.googleusercontent.com",
]);

const PALETTE_CACHE = new Map<string, PaletteColors>();

const FALLBACK_PALETTE: PaletteColors = {
  vibrant: "#ff2d55",
  darkVibrant: "#7c1438",
  lightVibrant: "#ff7a96",
  muted: "#5e5ce6",
  darkMuted: "#1a183b",
  accent: "#32ade6",
};

function isAllowedArtworkUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.hostname === "creatornode.audius.co") {
      return /^https:\/\/creatornode\.audius\.co\/content\/[A-Za-z0-9]{20,100}\/480x480\.jpg$/.test(rawUrl);
    }
    return (
      ALLOWED_IMAGE_HOSTS.has(parsed.hostname) ||
      parsed.hostname.endsWith(".googleusercontent.com") ||
      parsed.hostname.endsWith(".ggpht.com")
    );
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url")?.trim() ?? "";

  if (!url || !isAllowedArtworkUrl(url)) {
    return NextResponse.json({ palette: FALLBACK_PALETTE });
  }

  const cached = PALETTE_CACHE.get(url);
  if (cached) {
    return NextResponse.json({ palette: cached });
  }

  try {
    const imgRes = await fetch(url, {
      signal: AbortSignal.timeout(4500),
      headers: {
        "User-Agent": "Mozilla/5.0",
      },
    });
    if (!imgRes.ok) {
      return NextResponse.json({ palette: FALLBACK_PALETTE });
    }

    const arrayBuffer = await imgRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const swatches = await Vibrant.from(buffer).getPalette();

    const vibrant = swatches.Vibrant?.hex || swatches.LightVibrant?.hex || "#ff2d55";
    const darkVibrant = swatches.DarkVibrant?.hex || "#3b0f26";
    const lightVibrant = swatches.LightVibrant?.hex || vibrant;
    const muted = swatches.Muted?.hex || swatches.DarkMuted?.hex || "#5e5ce6";
    const darkMuted = swatches.DarkMuted?.hex || "#111322";
    const accent =
      swatches.LightVibrant?.hex ||
      swatches.Vibrant?.hex ||
      swatches.Muted?.hex ||
      "#32ade6";

    const palette: PaletteColors = {
      vibrant,
      darkVibrant,
      lightVibrant,
      muted,
      darkMuted,
      accent,
    };

    if (PALETTE_CACHE.size > 400) {
      const oldest = PALETTE_CACHE.keys().next().value;
      if (oldest) PALETTE_CACHE.delete(oldest);
    }
    PALETTE_CACHE.set(url, palette);

    return NextResponse.json(
      { palette },
      {
        headers: {
          "Cache-Control": "public, max-age=86400",
        },
      }
    );
  } catch {
    return NextResponse.json({ palette: FALLBACK_PALETTE });
  }
}
