import type { Track } from "../types/music";

type Candidates = { songs?: Track[]; videos?: Track[] };
const known = new Map<string, string[]>();
const resolved = new Map<string, string>();

function normalize(value: string) {
  return value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function song(title: string) {
  return normalize(title.replace(/\s*[(\[](?:(?:feat|ft)\.?\s.+|(?:official )?(?:music )?(?:audio|video))[)\]]/gi, ""));
}

// Match the recording, not just the query. Exclude covers, remixes and unrelated suggestions.
export function matchingSources(track: Track, results: Candidates): string[] {
  const title = song(track.title);
  const artist = normalize(track.artist.split(",")[0]);
  if (!title || !artist) return [];
  const matches = (candidate: Track, tolerance: number) => {
    const channel = normalize(candidate.artist.split(",")[0]);
    const name = song(candidate.title);
    return candidate.videoId && candidate.videoId !== track.videoId &&
      (channel === artist || channel === artist + "vevo") &&
      (name === title || name === artist + title) &&
      (!track.durationSeconds || !candidate.durationSeconds ||
        Math.abs(candidate.durationSeconds - track.durationSeconds) <= tolerance);
  };
  const songs = (results.songs ?? []).filter(t => matches(t, 8));
  // Official music videos can have a short intro or outro.
  const videos = (results.videos ?? []).filter(t => matches(t, 25));
  // Try both catalog types before cycling through duplicate album editions.
  return [...new Set([...songs.slice(0, 1), ...videos, ...songs.slice(1)].map(t => t.videoId))];
}

export function rememberSearchSources(results: Candidates) {
  for (const track of results.songs ?? []) {
    const ids = matchingSources(track, results);
    if (!ids.length) continue;
    if (known.size >= 200) known.clear();
    known.set(track.videoId, ids);
  }
}

export function preferredSource(id: string) {
  return resolved.get(id) ?? id;
}

export function confirmSource(id: string, source: string) {
  if (id === source) return;
  if (resolved.size >= 100) resolved.clear();
  resolved.set(id, source);
}

export async function nextSource(track: Track, attempted: string[], signal: AbortSignal) {
  resolved.delete(track.videoId);
  const available = (id: string) => !attempted.includes(id);
  const cached = [track.videoId, ...(known.get(track.videoId) ?? [])].find(available);
  if (cached) return cached;
  const q = `${track.artist} ${track.title} official video`;
  const response = await fetch("/api/search?q=" + encodeURIComponent(q), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(7500)]),
  });
  if (!response.ok) throw new Error("Catalog unavailable");
  const ids = matchingSources(track, await response.json());
  if (known.size >= 200) known.clear();
  known.set(track.videoId, ids);
  return ids.find(available);
}
