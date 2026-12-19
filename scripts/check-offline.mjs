import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

// Run the actual offline responder with a small in-memory audio fixture.
const worker = {
  self: { location: new URL("https://localhost/sw.js?v=test"), addEventListener() {} },
  URL, Headers, Response,
};
runInNewContext(await readFile(new URL("../public/sw.js", import.meta.url), "utf8"), worker);
worker.savedBlob = async id => id === "local-test" ? new Blob(["0123456789"], { type: "audio/mpeg" }) : null;
for (const [range, status, expected, contentRange] of [
  [null, 200, "0123456789", null],
  ["bytes=0-1", 206, "01", "bytes 0-1/10"],
  ["bytes=5-", 206, "56789", "bytes 5-9/10"],
  ["bytes=8-20", 206, "89", "bytes 8-9/10"],
  ["bytes=-3", 206, "789", "bytes 7-9/10"],
  ["bytes=10-", 416, "", "bytes */10"],
  ["bytes=3-1", 416, "", "bytes */10"],
  ["bytes=-", 416, "", "bytes */10"],
]) {
  const headers = new Headers();
  if (range) headers.set("Range", range);
  const response = await worker.serveAudio({ method: "GET", headers }, "local-test");
  assert.equal(response.status, status);
  assert.equal(response.headers.get("content-range"), contentRange);
  if (status < 400) {
    assert.equal(response.headers.get("content-length"), String(expected.length));
    assert.equal(response.headers.get("content-type"), "audio/mpeg");
  }
  assert.equal(await response.text(), expected);
}
const head = await worker.serveAudio({ method: "HEAD" }, "local-test");
assert.equal(head.headers.get("content-length"), "10");
assert.equal(head.body, null);
assert.equal((await worker.serveAudio({ method: "GET" }, "missing")).status, 404);
console.log("Offline audio metadata, seeking, suffix ranges and missing files passed");
