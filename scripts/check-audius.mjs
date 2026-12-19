import assert from "node:assert/strict";

const base = new URL(process.argv[2] ?? "http://localhost:3000");
async function get(path) {
  const res = await fetch(new URL(path, base), {signal: AbortSignal.timeout(20000)});
  assert.equal(res.status, 200, path + " HTTP " + res.status);
  const data = await res.json();
  assert.ok(data.tracks.length > 0, path + " is empty");
  for (const track of data.tracks) {
    assert.match(track.videoId, /^audius:[a-z0-9]+$/i);
    assert.equal(track.source, "audius");
    assert.ok(track.durationSeconds > 0 && track.title && track.artist);
    assert.equal(track.stream, undefined);
  }
  return data;
}

const catalog = await get("/api/audio");
assert.ok(catalog.albums.length >= 6);
console.log(catalog.tracks.length, "songs and", catalog.albums.length, "albums on Home");
const search = await get("/api/audio?q=RAC");
assert.ok(search.tracks.some(t => t.artist === "RAC"));
const album = await get("/api/album/audius-album:35323");
assert.equal(album.title, "YOU");
assert.ok(album.tracks.length >= 2 && album.tracks.every(t => t.album.id === album.id));
const station = await get("/api/audio?genre=Electronic");
console.log("RAC search,", album.tracks.length, "album tracks and", station.tracks.length, "electronic tracks passed");
const invalid = await fetch(new URL("/api/audio?genre=not-a-genre", base));
assert.equal(invalid.status, 400);
const id = album.tracks[0].videoId.slice(7);
const range = await fetch("https://api.audius.co/v1/tracks/" + id + "/stream?app_name=LuminaMusic", {
  headers: { Range: "bytes=512-1535", Origin: base.origin }, signal: AbortSignal.timeout(20000),
});
assert.equal(range.status, 206);
assert.match(range.headers.get("content-type"), /^audio\//);
assert.match(range.headers.get("content-range"), /^bytes 512-1535\//);
assert.equal((await range.arrayBuffer()).byteLength, 1024);
console.log("Audius byte-range seeking passed");
