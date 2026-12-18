import { NextRequest, NextResponse } from "next/server";
import { collection, originalsAlbum } from "@/lib/collection";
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

  if (albumId === originalsAlbum.browseId) {
    return NextResponse.json({
      type: "album", id: albumId, title: originalsAlbum.title,
      subtitle: originalsAlbum.artist, thumbnail: originalsAlbum.thumbnail,
      tracks: collection,
    } satisfies AlbumDetailPayload);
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

    if (tracks.length) ALBUM_CACHE.set(albumId, payload);
    return NextResponse.json(payload);
  } catch (error) {
    console.error(`[/api/album/${albumId}] error:`, error);
    return NextResponse.json(
      { error: "Unable to load album details." },
      { status: 500 }
    );
  }
}
