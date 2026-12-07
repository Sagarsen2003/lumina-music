import YTMusic from "ytmusic-api";
import type {
  AlbumSummary,
  ArtistSummary,
  PlaylistSummary,
  Track,
} from "@/types/music";
import { formatTime, upgradeArtworkUrl } from "@/lib/format";

let clientPromise: Promise<YTMusic> | null = null;

export async function getYtMusic(): Promise<YTMusic> {
  if (!clientPromise) {
    clientPromise = (async () => {
      const yt = new YTMusic();
      await yt.initialize({
        HL: "en",
        cache: { ttl: 5 * 60 * 1000, size: 250 },
        retry: { retries: 2, delay: 300 },
      });
      return yt;
    })().catch((err) => {
      clientPromise = null;
      throw err;
    });
  }
  return clientPromise;
}

interface ThumbnailLike {
  url: string;
  width?: number;
  height?: number;
}

export function pickBestThumbnail(
  thumbnails: ThumbnailLike[] | undefined,
  size = 540
): string {
  if (!thumbnails || thumbnails.length === 0) return "";
  const valid = thumbnails.filter(
    (t) =>
      typeof t?.url === "string" &&
      t.url.length > 0 &&
      !t.url.includes("meh_mini") &&
      !t.url.includes("no_thumbnail")
  );
  if (valid.length === 0) return "";
  const sorted = [...valid].sort((a, b) => (b.width ?? 0) - (a.width ?? 0));
  return upgradeArtworkUrl(sorted[0]?.url ?? "", size);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeSong(raw: any): Track | null {
  if (!raw || typeof raw.videoId !== "string" || !raw.videoId) return null;
  const rawTitle =
    (typeof raw.name === "string" ? raw.name.trim() : "") ||
    (typeof raw.title === "string" ? raw.title.trim() : "");
  if (!rawTitle) return null;

  const durationSeconds =
    typeof raw.duration === "number" && Number.isFinite(raw.duration)
      ? raw.duration
      : 0;
  const thumb = pickBestThumbnail(raw.thumbnails, 540);
  const thumbHigh = pickBestThumbnail(raw.thumbnails, 1080);

  const artists = Array.isArray(raw.artists)
    ? raw.artists
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((a: any) => ({
          id: a?.artistId ?? null,
          name: String(a?.name ?? "").trim(),
        }))
        .filter((a: { id: string | null; name: string }) => a.name.length > 0)
    : raw.artist && String(raw.artist.name ?? "").trim()
      ? [
          {
            id: raw.artist.artistId ?? null,
            name: String(raw.artist.name).trim(),
          },
        ]
      : [];

  const artistNames =
    artists.length > 0
      ? artists.map((a: { name: string }) => a.name).join(", ")
      : String(raw.artist?.name ?? "").trim() || "YouTube Music";

  return {
    videoId: raw.videoId,
    title: rawTitle,
    artist: artistNames,
    artists:
      artists.length > 0 ? artists : [{ id: null, name: artistNames }],
    album: raw.album
      ? {
          id: raw.album.albumId ?? null,
          name: String(raw.album.name ?? ""),
        }
      : null,
    durationSeconds,
    durationLabel: durationSeconds > 0 ? formatTime(durationSeconds) : "0:00",
    thumbnail: thumb,
    thumbnailHigh: thumbHigh || thumb,
    explicit: Boolean(raw.explicit),
    year: typeof raw.year === "number" ? raw.year : null,
    source: "ytmusic",
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeAlbum(raw: any): AlbumSummary | null {
  if (!raw || typeof raw.albumId !== "string" || !raw.albumId) return null;
  return {
    browseId: raw.albumId,
    playlistId: raw.playlistId ?? null,
    title: String(raw.name ?? "Untitled Album"),
    artist: String(raw.artist?.name ?? "Various Artists"),
    year: typeof raw.year === "number" ? raw.year : null,
    thumbnail: pickBestThumbnail(raw.thumbnails, 600),
    type: "Album",
    explicit: Boolean(raw.explicit),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizeArtist(raw: any): ArtistSummary | null {
  if (!raw || typeof raw.artistId !== "string" || !raw.artistId) return null;
  return {
    browseId: raw.artistId,
    name: String(raw.name ?? "Unknown Artist"),
    thumbnail: pickBestThumbnail(raw.thumbnails, 500),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function normalizePlaylist(raw: any): PlaylistSummary | null {
  if (!raw || typeof raw.playlistId !== "string" || !raw.playlistId) return null;
  return {
    playlistId: raw.playlistId,
    title: String(raw.name ?? "Untitled Playlist"),
    author: String(raw.artist?.name ?? "YouTube Music"),
    trackCount: typeof raw.videoCount === "number" ? raw.videoCount : undefined,
    thumbnail: pickBestThumbnail(raw.thumbnails, 600),
  };
}
