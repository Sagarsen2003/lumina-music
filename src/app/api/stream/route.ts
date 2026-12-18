import { NextRequest } from "next/server";
import { inCollection } from "@/lib/collection";
import { audioOrigin, catalogIds, isCatalogId, recording, remoteAudio, serveRecording } from "@/lib/server/audio-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function stream(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get("videoId")?.trim() ?? "";
  const mode = params.get("mode");
  try {
    if (mode === "capabilities") {
      const ids = await catalogIds();
      const hasBackendUrl = Boolean(audioOrigin());
      return Response.json({
        collectionStreamAvailable: true,
        directStreamAvailable: hasBackendUrl || ids.length > 0,
        catalogIds: ids,
        hasBackendUrl,
      }, { headers: { "Cache-Control": "no-store" } });
    }
    if (!inCollection(id) && !isCatalogId(id)) {
      return Response.json({error: "Invalid track ID"}, {status: 400});
    }
    const file = await recording(id);
    if (!file) return await remoteAudio(id, request, mode === "json");
    if (mode === "json") {
      return Response.json({videoId: id, mimeType: "audio/mpeg", filesize: file.size, source: "lumina"});
    }
    return serveRecording(file, request);
  } catch {
    return new Response(null, {status: request.signal.aborted ? 499 : 502});
  }
}

export const GET = stream;
export const HEAD = stream;
