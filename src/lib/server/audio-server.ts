import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { inCollection } from "@/lib/collection";

const folder = path.join(process.cwd(), "public", "audio");
export const isCatalogId = (id: string) => /^[a-zA-Z0-9_-]{11}$/.test(id);

export async function catalogIds() {
  const names = await readdir(folder);
  return names.filter(name => name.endsWith(".mp3") && isCatalogId(name.slice(0, -4)))
    .map(name => name.slice(0, -4));
}

// Only bundled recordings and exact catalog IDs can resolve to files.
export async function recording(id: string) {
  const bundled = inCollection(id);
  if (!bundled && (!isCatalogId(id) || !(await catalogIds()).includes(id))) return null;
  const name = bundled ? id.slice("lumina-".length) : id;
  const filename = path.join(folder, name + ".mp3");
  try {
    const file = await stat(filename);
    return file.isFile() && file.size > 0 ? { filename, size: file.size } : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function serveRecording(file: { filename: string; size: number }, request: Request) {
  const { size, filename } = file;
  const headers = new Headers({
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=3600, no-transform",
    "X-Stream-Source": "lumina",
    "X-Audio-Bytes": String(size),
  });
  const range = request.method === "HEAD" ? null : request.headers.get("range");
  let start = 0;
  let end = size - 1;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
    const first = match?.[1];
    const last = match?.[2];
    start = first ? Number(first) : Math.max(0, size - Number(last));
    if (first && last) end = Math.min(end, Number(last));
    if ((!first && !last) || start > end) {
      return new Response(null, {status: 416, headers: {"Content-Range": "bytes */" + size}});
    }
    headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
  }
  headers.set("Content-Length", String(end - start + 1));
  const body = request.method === "HEAD" ? null : Readable.toWeb(
    createReadStream(filename, { start, end, signal: request.signal })
  ) as ReadableStream<Uint8Array>;
  return new Response(body, {status: range ? 206 : 200, headers});
}

// Only the operator can select the upstream. The client supplies a track ID,
// never a URL, path, credential or arbitrary upstream query parameters.
export function audioOrigin() {
  const raw = process.env.AUDIO_ORIGIN_URL?.trim() || process.env.STREAM_BACKEND_URL?.trim();
  if (!raw || !URL.canParse(raw)) return null;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) return null;
  return { url, files: Boolean(process.env.AUDIO_ORIGIN_URL?.trim()) };
}

export async function remoteAudio(id: string, request: Request, metadata = false) {
  const origin = audioOrigin();
  if (!origin || !isCatalogId(id) || request.headers.has("x-lumina-stream-proxy")) {
    return new Response(null, {status: 404});
  }
  const url = origin.url;
  url.pathname = url.pathname.replace(/\/+$/, "") + (origin.files ? "/" + id + ".mp3" : "/api/stream");
  if (!origin.files) url.searchParams.set("videoId", id);
  const headers = new Headers({ "Accept-Encoding": "identity", "x-lumina-stream-proxy": "1" });
  const range = request.headers.get("range");
  if (range && !metadata && request.method !== "HEAD") {
    if (!/^bytes=(?:\d+-\d*|-\d+)$/i.test(range)) return new Response(null, {status: 416});
    headers.set("Range", range);
  }
  const token = process.env.AUDIO_ORIGIN_TOKEN?.trim();
  if (token) headers.set("Authorization", "Bearer " + token);
  const head = metadata || request.method === "HEAD";
  const upstream = await fetch(url, {
    headers, method: head ? "HEAD" : "GET", redirect: "error", cache: "no-store",
    signal: request.signal,
  });
  if (upstream.status === 416) {
    await upstream.body?.cancel();
    return new Response(null, {status: 416, headers: {"Content-Range": upstream.headers.get("Content-Range") || "bytes */*"}});
  }
  const mimeType = upstream.headers.get("Content-Type");
  if (![200, 206].includes(upstream.status) || !mimeType?.startsWith("audio/")) {
    await upstream.body?.cancel();
    return new Response(null, {status: upstream.status === 404 ? 404 : 502});
  }
  if (metadata) return Response.json({videoId: id, mimeType, source: "origin"});
  const responseHeaders = new Headers({"Cache-Control": "private, no-store", "X-Stream-Source": "origin"});
  for (const key of ["Content-Type", "Content-Length", "Content-Range", "Accept-Ranges"]) {
    const value = upstream.headers.get(key);
    if (value) responseHeaders.set(key, value);
  }
  return new Response(head ? null : upstream.body, {status: upstream.status, headers: responseHeaders});
}
