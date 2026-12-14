import type { Track } from "@/types/music";

export interface HistoryPlay {
  timestamp: number;
  track: Track;
}

// Takeout combines regular YouTube and Music. Skip unrelated activity, deleted
// videos and advertising. Keep only the metadata needed to play a recent track.
export function readMusicHistory(json: string, limit: number): HistoryPlay[] {
  const rows: unknown = JSON.parse(json.replace(/^\uFEFF/, ""));
  if (!Array.isArray(rows)) throw new Error("Invalid watch history");
  const plays = new Map<string, HistoryPlay>();
  const now = Date.now();
  for (const row of rows) {
    if (!row || typeof row.titleUrl !== "string" || typeof row.title !== "string" ||
        typeof row.time !== "string") continue;
    const timestamp = Date.parse(row.time);
    if (!Number.isFinite(timestamp) || timestamp > now || timestamp <= 0) continue;
    let url: URL;
    try { url = new URL(row.titleUrl); } catch { continue; }
    if (url.protocol !== "https:" || url.pathname !== "/watch" ||
        !/^(?:(?:www|music|m)\.)?youtube\.com$/.test(url.hostname)) continue;
    const videoId = url.searchParams.get("v");
    if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) continue;
    if ((plays.get(videoId)?.timestamp ?? 0) >= timestamp) continue;
    const channel = row.subtitles?.[0]?.name;
    const artist = typeof channel === "string" ? channel.trim().slice(0, 160) : "";
    if (url.hostname !== "music.youtube.com" && row.header !== "YouTube Music" &&
        !(Array.isArray(row.products) && row.products.includes("YouTube Music")) &&
        !/(?: - Topic|VEVO)$/i.test(artist)) continue;
    const title = row.title.replace(/^Watched\s+/i, "").trim().slice(0, 260);
    if (!title || /^https?:\/\//i.test(title)) continue;
    plays.set(videoId, {
      timestamp,
      track: {
        videoId, title, artist: artist.replace(/ - Topic$/i, "") || "YouTube Music",
        durationLabel: "", durationSeconds: 0, source: "ytmusic",
        thumbnail: "https://i.ytimg.com/vi/" + videoId + "/hqdefault.jpg",
      },
    });
  }
  return [...plays.values()].sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
}
