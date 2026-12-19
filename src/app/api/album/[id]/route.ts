import { isAudioAlbum } from "@/lib/audius";
import { audioAlbum } from "@/lib/server/audius";
import { NextRequest, NextResponse } from "next/server";
import type { Track } from "@/types/music";
import { TtlLruCache } from "@/lib/server/lru-cache";
import {
  getYtMusic,
  normalizeSong,
  pickBestThumbnail,
} from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

interface AlbumDetailPayload {
  type: "album";
  id: string;
  title: string;
  subtitle: string;
  year?: number | null;
  thumbnail: string;
  tracks: Track[];
}

const ALBUM_CACHE = new TtlLruCache<string, AlbumDetailPayload>({
  maxEntries: 200,
  defaultTtlMs: 15 * 60 * 1000,
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let albumId = "";
  try {
    albumId = decodeURIComponent(id || "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid album id" }, { status: 400 });
  }

  if (!albumId) {
    return NextResponse.json({ error: "Missing album id" }, { status: 400 });
  }

  if (isAudioAlbum(albumId)) {
    try {
      const album = await audioAlbum(albumId);
      if (!album) return NextResponse.json({error: "Album unavailable"}, {status: 404});
      return NextResponse.json(album, {headers: {"Cache-Control": "public, max-age=60, s-maxage=300"}});
    } catch {
      return NextResponse.json({error: "Unable to load Audius album"}, {status: 503});
    }
  }

  const cached = ALBUM_CACHE.get(albumId);
  if (cached) {
    return NextResponse.json(cached);
  }

  try {
    const yt = await getYtMusic();

    const album = await yt.getAlbum(albumId);
    const albumThumb = pickBestThumbnail(album.thumbnails, 800);
    const tracks: Track[] = (album.songs ?? [])
      .map((song) => normalizeSong(song))
      .filter((t): t is Track => Boolean(t))
      .map((t) => ({
        ...t,
        thumbnail: t.thumbnail || albumThumb,
        thumbnailHigh: t.thumbnailHigh || albumThumb,
        album: t.album ?? { id: album.albumId, name: album.name },
      }));

    const payload: AlbumDetailPayload = {
      type: "album",
      id: album.albumId,
      title: album.name,
      subtitle: album.artist?.name ?? "Album",
      year: album.year,
      thumbnail: albumThumb,
      tracks,
    };

    ALBUM_CACHE.set(albumId, payload);
    return NextResponse.json(payload);
  } catch (error) {
    console.error(`[/api/album/${albumId}] error:`, error);
    return NextResponse.json(
      { error: "Unable to load album details." },
      { status: 500 }
    );
  }
}
