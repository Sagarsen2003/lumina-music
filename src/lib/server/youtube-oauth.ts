import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";
import { google, type youtube_v3 } from "googleapis";
import { getAuthSecret } from "@/lib/auth";
import type { PlaylistSummary, Track } from "@/types/music";
import { formatTime } from "@/lib/format";

export async function getYoutubeOAuthClient(request: NextRequest): Promise<{
  youtube: youtube_v3.Youtube | null;
  userEmail: string | null;
  authError?: string;
}> {
  const token = await getToken({
    req: request,
    secret: getAuthSecret(),
  });

  if (!token?.accessToken || token.error || (token.accessTokenExpires && token.accessTokenExpires <= Date.now())) {
    return {
      youtube: null,
      userEmail: null,
      authError: token?.error,
    };
  }

  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET
  );
  oauth2Client.setCredentials({
    access_token: token.accessToken,
    refresh_token: token.refreshToken,
  });

  return {
    youtube: google.youtube({ version: "v3", auth: oauth2Client }),
    userEmail: typeof token.email === "string" ? token.email : null,
    authError: token.error,
  };
}

function getGoogleErrorParts(err: unknown): { code: number; details: string } {
  const anyErr = err as {
    code?: number;
    status?: number;
    message?: string;
    errors?: Array<{ reason?: string; message?: string }>;
  };
  const code = Number(anyErr?.code ?? anyErr?.status ?? 0);
  const msg = String(anyErr?.message ?? "");
  const reasons = Array.isArray(anyErr?.errors)
    ? anyErr.errors.map((e) => `${e?.reason ?? ""} ${e?.message ?? ""}`).join(" ")
    : "";
  return { code, details: `${msg} ${reasons}` };
}

export function isGoogleAuthInvalidError(err: unknown): boolean {
  const { code, details } = getGoogleErrorParts(err);
  return (
    code === 401 ||
    /invalid authentication credentials|invalid_grant|unauthenticated|authError/i.test(
      details
    )
  );
}

export function isInsufficientScopeError(err: unknown): boolean {
  const { code, details } = getGoogleErrorParts(err);
  return (
    code === 403 ||
    /insufficient.*scope|insufficientPermissions|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(
      details
    )
  );
}

export function parseIsoDuration(iso: string | null | undefined): number {
  if (!iso) return 0;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/i.exec(iso);
  if (!match) return 0;
  const hours = Number(match[1] ?? 0);
  const minutes = Number(match[2] ?? 0);
  const seconds = Number(match[3] ?? 0);
  return hours * 3600 + minutes * 60 + seconds;
}

export function pickYoutubeThumbnail(
  thumbs: youtube_v3.Schema$ThumbnailDetails | undefined
): string {
  return (
    thumbs?.maxres?.url ||
    thumbs?.standard?.url ||
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.default?.url ||
    ""
  );
}

export function cleanChannelArtist(name: string | null | undefined): string {
  if (!name) return "YouTube Music";
  return name.replace(/\s*-\s*Topic$/i, "").trim() || "YouTube Music";
}

export function mapYoutubeVideoToTrack(
  video: youtube_v3.Schema$Video
): Track | null {
  const videoId = video.id;
  if (!videoId) return null;
  const durationSeconds = parseIsoDuration(video.contentDetails?.duration);
  const thumb = pickYoutubeThumbnail(video.snippet?.thumbnails);

  return {
    videoId,
    title: video.snippet?.title || "Untitled Track",
    artist: cleanChannelArtist(video.snippet?.channelTitle),
    durationSeconds,
    durationLabel: durationSeconds > 0 ? formatTime(durationSeconds) : "0:00",
    thumbnail: thumb,
    thumbnailHigh: thumb,
    source: "ytmusic",
  };
}

export function mapPlaylistItemToTrack(
  item: youtube_v3.Schema$PlaylistItem,
  durationById: Map<string, number>
): Track | null {
  const videoId =
    item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
  if (!videoId) return null;

  const title = item.snippet?.title || "Untitled Track";
  if (title === "Deleted video" || title === "Private video") return null;

  const durationSeconds = durationById.get(videoId) ?? 0;
  const thumb = pickYoutubeThumbnail(item.snippet?.thumbnails);

  return {
    videoId,
    title,
    artist: cleanChannelArtist(
      item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle
    ),
    durationSeconds,
    durationLabel: durationSeconds > 0 ? formatTime(durationSeconds) : "0:00",
    thumbnail: thumb,
    thumbnailHigh: thumb,
    source: "ytmusic",
  };
}

export function mapYoutubePlaylist(
  pl: youtube_v3.Schema$Playlist
): PlaylistSummary | null {
  if (!pl.id) return null;
  return {
    playlistId: pl.id,
    title: pl.snippet?.title || "Untitled Playlist",
    author: pl.snippet?.channelTitle || "YouTube Music",
    trackCount: pl.contentDetails?.itemCount ?? 0,
    thumbnail: pickYoutubeThumbnail(pl.snippet?.thumbnails),
    description: pl.snippet?.description || undefined,
  };
}
