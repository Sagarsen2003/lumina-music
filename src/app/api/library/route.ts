import { getToken } from "next-auth/jwt";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { authOptions, googleProfileId } from "@/lib/auth";
import { EQ_PRESETS } from "@/lib/audio-eq";

const id = z.string().min(1).max(512);
const label = z.string().max(4096);
const image = label.refine(value => !value || /^(https?:\/\/|\/(?!\/))/.test(value));
const ref = z.object({ name: label, id: label.nullish() });
const track = z.object({
  videoId: id, title: label, artist: label, artists: z.array(ref).optional(),
  album: ref.nullish(), durationSeconds: z.number(), durationLabel: label,
  thumbnail: image, thumbnailHigh: image.optional(), explicit: z.boolean().optional(),
  year: z.number().nullish(), source: z.enum(["ytmusic", "curated", "audius"]).optional(),
});
const year = z.number().nullish();
const history = z.object({
  key: label, id, kind: z.enum(["song", "album", "playlist"]), timestamp: z.number(),
  title: label, subtitle: label, thumbnail: image, source: z.literal("local"),
  explicit: z.boolean().optional(), track: track.optional(),
  album: z.object({
    browseId: id, playlistId: label.nullish(), title: label, artist: label, year,
    thumbnail: image, type: label.optional(), explicit: z.boolean().optional(),
  }).optional(),
  playlist: z.object({
    playlistId: id, browseId: label.optional(), title: label, author: label.optional(),
    trackCount: z.number().optional(), thumbnail: image, description: z.string().optional(),
  }).optional(),
});
const revision = z.number().int().nonnegative();
const upload = z.strictObject({
  revision,
  library: z.strictObject({
    likedSongs: z.array(track),
    recentlyPlayed: z.array(track).max(25),
    playlists: z.array(z.object({
      id, name: label, description: z.string().optional(), createdAt: z.number(),
      updatedAt: z.number(), tracks: z.array(track),
    })),
    entries: z.array(history).max(36),
    settings: z.object({
      theme: z.enum(["dark", "light"]).optional(),
      opacity: z.number().min(15).max(120).optional(),
      dsp: z.object({
        eqBands: z.array(z.number().min(-12).max(12)).length(10),
        eqPreset: z.enum(["custom", ...EQ_PRESETS.map(p => p.id)]),
        normalizationEnabled: z.boolean(), isAutoplayEnabled: z.boolean(),
        crossfadeEnabled: z.boolean(), crossfadeSeconds: z.number().min(1).max(12),
      }).optional(),
    }),
  }),
});

function reply(status: number, data: unknown = {}) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function sync(req: NextRequest) {
  const token = await getToken({ req, secret: authOptions.secret });
  if (!token?.sub) return reply(401);
  const owner = googleProfileId(token.sub);
  // A different tab can switch accounts while a local edit is pending.
  if (req.headers.get("x-lumina-profile") !== owner) return reply(403);
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim();
  const secret = process.env.LUMINA_SYNC_SECRET?.trim();
  if (!url || !key || !secret) return reply(503);

  let version = Number(req.nextUrl.searchParams.get("revision") || 0);
  let library;
  if (req.method === "PUT") {
    if (req.headers.get("origin") !== new URL(process.env.NEXTAUTH_URL || req.url).origin)
      return reply(403);
    if (!req.headers.get("content-type")?.startsWith("application/json")) return reply(415);
    const limit = 2 * 1024 * 1024;
    if (Number(req.headers.get("content-length")) > limit) return reply(413);
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength > limit) return reply(413);
    try {
      const parsed = upload.safeParse(JSON.parse(new TextDecoder().decode(bytes)));
      if (!parsed.success) return reply(400);
      version = parsed.data.revision;
      library = parsed.data.library;
    } catch {
      return reply(400);
    }
  }
  if (!revision.safeParse(version).success) return reply(400);

  try {
    const result = await fetch(new URL("/rest/v1/rpc/lumina_sync", url), {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(8000),
      headers: { apikey: key, "x-lumina-sync": secret, "x-lumina-owner": owner, "Content-Type": "application/json" },
      body: JSON.stringify({ p_owner: owner, p_revision: version, p_library: library }),
    });
    if (!result.ok) return reply(502);
    const data = await result.json();
    return data.conflict ? reply(409) : reply(200, data);
  } catch {
    return reply(502);
  }
}

export { sync as GET, sync as PUT };
