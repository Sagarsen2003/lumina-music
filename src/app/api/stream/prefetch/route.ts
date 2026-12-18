import { NextRequest } from "next/server";
import { isCatalogId, recording } from "@/lib/server/audio-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Probe only bundled recordings. Don't fan out to an external provider when browsing.
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const ids: unknown[] = Array.isArray(body?.videoIds) ? body.videoIds.slice(0, 8) : [];
  const valid = ids.filter((id): id is string => typeof id === "string" && isCatalogId(id));
  const files = await Promise.all([...new Set(valid)].map(recording));
  return Response.json({ warmed: files.filter(Boolean).length });
}
