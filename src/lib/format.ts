import type { LyricLine } from "@/types/music";

export function formatCount(
  count: number,
  singular: string,
  plural = `${singular}s`
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / 3600);
  const mins = Math.floor((whole % 3600) / 60);
  const secs = whole % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Upgrade Googleusercontent / YouTube Music thumbnail URLs to crisp square resolution
 * while falling back cleanly for i.ytimg.com URLs.
 */
export function upgradeArtworkUrl(url: string | undefined | null, size = 720): string {
  if (!url) return "";
  if (url.includes("lh3.googleusercontent.com") || url.includes("yt3.googleusercontent.com")) {
    return url.replace(/=w\d+-h\d+[^&\s]*/i, `=w${size}-h${size}-l90-rj`);
  }
  if (url.includes("i.ytimg.com") && url.includes("hqdefault")) {
    return url.replace("hqdefault.jpg", "sddefault.jpg");
  }
  return url;
}

/**
 * Parse LRC formatted synced lyrics (`[mm:ss.xx] Line text`) into sorted LyricLine entries.
 */
export function parseSyncedLrc(lrc: string): LyricLine[] {
  if (!lrc) return [];
  const lines: LyricLine[] = [];
  const tagRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;
    tagRegex.lastIndex = 0;

    while ((match = tagRegex.exec(rawLine)) !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fractionRaw = match[3] ?? "0";
      const millis =
        fractionRaw.length === 1
          ? Number(fractionRaw) * 100
          : fractionRaw.length === 2
            ? Number(fractionRaw) * 10
            : Number(fractionRaw.slice(0, 3));
      timestamps.push(minutes * 60_000 + seconds * 1000 + millis);
    }

    if (timestamps.length === 0) continue;
    const text = rawLine.replace(tagRegex, "").trim();
    if (!text) continue;

    for (const timeMs of timestamps) {
      lines.push({
        timeMs,
        timeSeconds: timeMs / 1000,
        text,
      });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

export function sanitizeTitleForLyrics(title: string): string {
  return title
    .replace(
      /\((feat\.|ft\.|featuring|with|official|video|music video|audio|lyric|lyrics|visualizer|remaster(?:ed)?|live|explicit|clean|radio edit|version|single|mono|stereo)[^)]*\)/gi,
      ""
    )
    .replace(
      /\[(feat\.|ft\.|featuring|with|official|video|music video|audio|lyric|lyrics|visualizer|remaster(?:ed)?|live|explicit|clean)[^\]]*\]/gi,
      ""
    )
    .replace(/\s+-\s+(from\s+["'“].*|official.*|remaster(?:ed)?.*|radio edit.*|single version.*|live.*)$/i, "")
    .replace(/\s+\|\s+.*$/, "")
    .replace(/\s+/g, " ")
    .trim();
}
