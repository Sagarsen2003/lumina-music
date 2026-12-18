import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const base = new URL(process.argv[2] ?? "http://localhost:3000");
const get = (path, options) => fetch(new URL(path, base), options);
const capabilities = await (await get("/api/stream?mode=capabilities")).json();
assert.equal(capabilities.collectionStreamAvailable, true);

const album = await (await get("/api/album/lumina-originals")).json();
assert.deepEqual(album.tracks.map(track => track.videoId), ["lumina-afterglow", "lumina-blue-hour", "lumina-daybreak"]);

for (const id of ["afterglow", "blue-hour", "daybreak"]) {
  const original = await readFile(new URL("../public/audio/" + id + ".mp3", import.meta.url));
  const path = "/api/stream?videoId=lumina-" + id;
  const head = await get(path, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(new URL(head.url).origin, base.origin);
  assert.match(head.headers.get("content-type"), /^audio\/mpeg/);
  assert.equal(head.headers.get("accept-ranges"), "bytes");
  assert.equal(Number(head.headers.get("x-audio-bytes")), original.length);
  // Next.js can omit Content-Length on streamed responses.
  if (head.headers.has("content-length")) assert.equal(Number(head.headers.get("content-length")), original.length);
  const meta = await (await get(path + "&mode=json")).json();
  assert.equal(meta.filesize, original.length);
  assert.equal(meta.source, "lumina");
  const part = await get(path, { headers: { Range: "bytes=512-1535" } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 512-1535/" + original.length);
  const bytes = Buffer.from(await part.arrayBuffer());
  assert.ok(bytes.equals(original.subarray(512, 1536)), id + " range mismatch");
  const suffix = await get(path, {headers: {Range: "bytes=-32"}});
  assert.equal(suffix.status, 206);
  assert.ok(Buffer.from(await suffix.arrayBuffer()).equals(original.subarray(-32)));
  const outside = await get(path, {headers: {Range: "bytes=" + original.length + "-"}});
  assert.equal(outside.status, 416);
  assert.equal(outside.headers.get("content-range"), "bytes */" + original.length);
  const full = await get(path);
  assert.equal(full.status, 200);
  assert.ok(Buffer.from(await full.arrayBuffer()).equals(original), id + " file mismatch");
  console.log(id, "HEAD, seek and download passed");
}

assert.equal((await get("/api/stream?videoId=lumina-unknown-track")).status, 400);
console.log("Unknown collection ID rejected");
