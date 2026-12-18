import type { Track } from "@/types/music";

export const originalsAlbum = {
  browseId: "lumina-originals",
  title: "Lumina Originals",
  artist: "Lumina",
  thumbnail: "/audio/afterglow.svg",
};

function instrumental(id: string, title: string, durationSeconds: number): Track {
  return {
    videoId: "lumina-" + id,
    title,
    artist: "Lumina",
    album: { id: originalsAlbum.browseId, name: originalsAlbum.title },
    durationSeconds,
    durationLabel: formatTime(durationSeconds),
    thumbnail: "/audio/" + id + ".svg",
    source: "curated",
  };
}

export function formatTime(seconds: number) {
  return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
}

export const collection = [
  instrumental("afterglow", "Afterglow", 64),
  instrumental("blue-hour", "Blue Hour", 76),
  instrumental("daybreak", "Daybreak", 52),
];

export const inCollection = (id: string) => collection.some(track => track.videoId === id);
export const isImport = (id: string) => id.startsWith("local-") && id.length > 11;
export const isNativeTrack = (id: string) => inCollection(id) || isImport(id);
