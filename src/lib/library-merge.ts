import type { Track, LiveHistoryEntry, UserPlaylist } from "@/types/music";
import type { EqPresetId } from "@/lib/audio-eq";

export interface DspSettings {
  eqBands: number[];
  eqPreset: EqPresetId;
  normalizationEnabled: boolean;
  isAutoplayEnabled: boolean;
  crossfadeEnabled: boolean;
  crossfadeSeconds: number;
}

export interface Settings {
  theme?: "dark" | "light";
  opacity?: number;
  dsp?: DspSettings;
}

export interface LibraryData {
  likedSongs: Track[];
  playlists: UserPlaylist[];
  recentlyPlayed: Track[];
}

export interface CloudLibrary extends LibraryData {
  entries: LiveHistoryEntry[];
  settings: Settings;
}

// Postgres jsonb may reorder object keys. Array order still matters.
export function equal(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const left = a as Record<string, unknown>, right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const k of keys) if (!equal(left[k], right[k])) return false;
  return true;
}

function mergeList<T>(
  base: T[], local: T[], remote: T[], key: (item: T) => string,
  combine?: (old: T | undefined, here: T, there: T) => T,
  append = false
): T[] {
  if (equal(local, base)) return remote;
  if (equal(remote, base) || equal(local, remote)) return local;
  const index = (items: T[]) => new Map(items.map(item => [key(item), item]));
  const before = index(base), here = index(local), there = index(remote);
  // Keep removals from either device. Preserve reordering even if the other
  // device just appended a song to this playlist.
  const shared = (items: T[]) => items.map(key).filter(k => before.has(k) && here.has(k) && there.has(k));
  const reordered = !equal(shared(base), shared(local));
  const first = reordered ? local : remote;
  const other = reordered ? remote : local;
  const extra = other.filter(item => !(reordered ? here : there).has(key(item)));
  const order = append || reordered ? [...first, ...extra] : [...extra, ...first];
  const result = new Map<string, T>();
  for (const item of order) {
    const k = key(item), a = here.get(k), b = there.get(k), old = before.get(k);
    if (old && (!a || !b)) continue;
    result.set(k, a && b && combine ? combine(old, a, b) : item);
  }
  return [...result.values()];
}

function mergeFields<T extends object>(base: Partial<T>, local: T, remote: T): T {
  const result = { ...remote };
  for (const k of Object.keys(local) as (keyof T)[]) {
    if (!equal(local[k], base[k])) result[k] = local[k];
  }
  return result;
}

const trackId = (t: Track) => t.videoId;

export function mergeLibrary(base: CloudLibrary, local: CloudLibrary, remote: CloudLibrary): CloudLibrary {
  if (equal(local, base)) return remote;
  if (equal(remote, base)) return local;
  const settings = mergeFields(base.settings, local.settings, remote.settings);
  if (local.settings.dsp && remote.settings.dsp) {
    settings.dsp = mergeFields(base.settings.dsp ?? {}, local.settings.dsp, remote.settings.dsp);
  }
  return {
    likedSongs: mergeList(base.likedSongs, local.likedSongs, remote.likedSongs, trackId),
    playlists: mergeList(base.playlists, local.playlists, remote.playlists, p => p.id,
      (old, a, b) => ({
        ...mergeFields(old ?? {}, a, b),
        updatedAt: Math.max(a.updatedAt, b.updatedAt),
        tracks: mergeList(old?.tracks ?? [], a.tracks, b.tracks, trackId, undefined, true),
      })),
    recentlyPlayed: mergeList(base.recentlyPlayed, local.recentlyPlayed, remote.recentlyPlayed, trackId).slice(0, 25),
    entries: mergeList(base.entries, local.entries, remote.entries, e => e.key,
      (_, a, b) => a.timestamp >= b.timestamp ? a : b)
      .sort((a, b) => b.timestamp - a.timestamp).slice(0, 36),
    settings,
  };
}
