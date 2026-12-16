// Run with Node 22.18+ (native TypeScript support).
import assert from "node:assert/strict";
import test from "node:test";
import { equal, mergeLibrary } from "../src/lib/library-merge.ts";

const t = videoId => ({ videoId });
const empty = { likedSongs: [], playlists: [], recentlyPlayed: [], entries: [], settings: {} };
const playlist = { id: "p", name: "Drive", tracks: ["a", "b", "c"].map(t), updatedAt: 1 };
const base = { ...empty, playlists: [playlist], likedSongs: [t("a")] };

test("an unchanged device restores the remote library, including deletions", () => {
  assert.deepEqual(mergeLibrary(base, structuredClone(base), empty), empty);
  assert.ok(equal({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 }));
  assert.ok(!equal([1, 2], [2, 1]));
});

test("an offline unlike and a new like on another device both survive", () => {
  const local = { ...base, likedSongs: [] };
  const remote = { ...base, likedSongs: [t("b"), t("a")] };
  assert.deepEqual(mergeLibrary(base, local, remote).likedSongs, [t("b")]);
});

test("playlist rename, reorder, removal and new tracks merge", () => {
  const local = { ...base, playlists: [{ ...playlist, tracks: ["c", "a", "d"].map(t), updatedAt: 2 }] };
  const remote = { ...base, playlists: [{ ...playlist, name: "Night", tracks: [...playlist.tracks, t("e")], updatedAt: 3 }] };
  const [result] = mergeLibrary(base, local, remote).playlists;
  assert.equal(result.name, "Night");
  assert.equal(result.updatedAt, 3);
  assert.deepEqual(result.tracks, ["c", "a", "d", "e"].map(t));
  assert.deepEqual(mergeLibrary(base, local, empty).playlists, []);
});

test("history is deduplicated, timestamp ordered and capped", () => {
  const entries = Array.from({ length: 36 }, (_, i) => ({ key: String(i), timestamp: 36 - i }));
  const local = { ...base, entries };
  const remote = { ...base, entries: [{ key: "2", timestamp: 40 }, { key: "new", timestamp: 37 }] };
  const result = mergeLibrary(base, local, remote).entries;
  assert.equal(result.length, 36);
  assert.equal(new Set(result.map(e => e.key)).size, 36);
  assert.deepEqual(result.slice(0, 2), remote.entries);
});

test("independent settings and edits during upload survive", () => {
  const original = { ...base, settings: { theme: "dark", dsp: { crossfadeEnabled: false, isAutoplayEnabled: true } } };
  const local = { ...base, settings: { theme: "light", dsp: { crossfadeEnabled: true, isAutoplayEnabled: true } } };
  const remote = { ...base, settings: { theme: "dark", dsp: { crossfadeEnabled: false, isAutoplayEnabled: false } } };
  assert.deepEqual(mergeLibrary(original, local, remote).settings, {
    theme: "light", dsp: { crossfadeEnabled: true, isAutoplayEnabled: false },
  });
});
