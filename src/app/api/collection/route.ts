import { NextRequest, NextResponse } from "next/server";
import type { AlbumSummary, Track } from "@/types/music";
import {
  getYtMusic,
  normalizeAlbum,
  normalizeSong,
  pickBestThumbnail,
} from "@/lib/server/ytmusic-client";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const type = searchParams.get("type") ?? "album";
  const id = searchParams.get("id")?.trim() ?? "";

  if (!id) {
    return NextResponse.json({ error: "Missing collection id" }, { status: 400 });
  }

  try {
    const yt = await getYtMusic();

    if (type === "album") {
      const album = await yt.getAlbum(id);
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

      return NextResponse.json({
        type: "album",
        id: album.albumId,
        title: album.name,
        subtitle: album.artist?.name ?? "Album",
        year: album.year,
        thumbnail: albumThumb,
        tracks,
      });
    }

    if (type === "playlist") {
      // Keep the show's identity and artwork from Explore. The playlist API
      // takes the embedded PL identifier and cannot resolve MPSP metadata.
      const isPodcast = id.startsWith("MPSP");
      const normalizedId = id.replace(/^VL/, "").replace(/^MPSP(?=PL)/, "");
      const [metaRes, videosRes] = await Promise.allSettled([
        isPodcast ? null : yt.getPlaylist(id),
        yt.getPlaylistVideos(normalizedId),
      ]);

      const meta = metaRes.status === "fulfilled" ? metaRes.value : null;
      const videos = videosRes.status === "fulfilled" ? videosRes.value : [];
      let tracks: Track[] = videos
        .map((v) => normalizeSong(v))
        .filter((t): t is Track => Boolean(t));

      if (!isPodcast && tracks.length === 0) {
        const upNext = await yt.getUpNexts(normalizedId).catch(() => []);
        tracks = upNext
          .map((u) => normalizeSong(u))
          .filter((t): t is Track => Boolean(t));
      }

      if (!isPodcast && tracks.length === 0 && meta?.name) {
        const searchFallback = await yt
          .searchSongs(meta.name, { limit: 15 })
          .catch(() => []);
        tracks = searchFallback
          .map((s) => normalizeSong(s))
          .filter((t): t is Track => Boolean(t));
      }

      return NextResponse.json({
        type: "playlist",
        id,
        title: isPodcast ? "" : meta?.name ?? "Playlist",
        subtitle: isPodcast ? "" : meta?.artist?.name ?? "YouTube Music",
        thumbnail: isPodcast ? "" :
          pickBestThumbnail(meta?.thumbnails, 800) || tracks[0]?.thumbnail || "",
        tracks,
      });
    }

    if (type === "artist") {
      const [artistRes, songsRes, albumsRes] = await Promise.allSettled([
        yt.getArtist(id),
        yt.getArtistSongs(id),
        yt.getArtistAlbums(id),
      ]);

      const artist = artistRes.status === "fulfilled" ? artistRes.value : null;
      const songsRaw =
        songsRes.status === "fulfilled" && songsRes.value.length > 0
          ? songsRes.value
          : artist?.topSongs ?? [];
      const albumsRaw =
        albumsRes.status === "fulfilled" && albumsRes.value.length > 0
          ? albumsRes.value
          : artist?.topAlbums ?? [];

      const tracks: Track[] = songsRaw
        .map((s) => normalizeSong(s))
        .filter((t): t is Track => Boolean(t));
      const albums: AlbumSummary[] = albumsRaw
        .map((a) => normalizeAlbum(a))
        .filter((a): a is AlbumSummary => Boolean(a));

      return NextResponse.json({
        type: "artist",
        id,
        title: artist?.name ?? "Artist",
        subtitle: "Artist Essentials",
        thumbnail:
          pickBestThumbnail(artist?.thumbnails, 800) ||
          tracks[0]?.thumbnail ||
          "",
        tracks,
        albums,
      });
    }

    if (type === "radio") {
      const upNext = await yt.getUpNexts(id);
      const tracks: Track[] = upNext
        .map((u) => normalizeSong(u))
        .filter((t): t is Track => Boolean(t));
      return NextResponse.json({
        type: "radio",
        id,
        title: "Infinite Radio Mix",
        subtitle: "Generated from current track",
        thumbnail: tracks[0]?.thumbnail ?? "",
        tracks,
      });
    }

    return NextResponse.json({ error: "Unsupported collection type" }, { status: 400 });
  } catch (error) {
    console.error("[/api/collection] error:", error);
    return NextResponse.json(
      { error: "Unable to load collection details." },
      { status: 500 }
    );
  }
}
