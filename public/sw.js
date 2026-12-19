// Audio is stored explicitly in IndexedDB. Only cache the public Downloads
// shell and its static dependencies, never API, OAuth or account responses.
const prefix = "lumina-shell-";
const name = prefix + new URL(self.location.href).searchParams.get("v");
const assets = ["/lumina-logo.png", "/audio/afterglow.svg", "/audio/blue-hour.svg", "/audio/daybreak.svg"];

async function installShell() {
  const response = await fetch("/downloads", { credentials: "omit", cache: "reload" });
  if (!response.ok || response.redirected) throw new Error("Downloads unavailable");
  const html = await response.clone().text();
  const dependencies = new Set(assets);
  for (const match of html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)) {
    dependencies.add(match[1].replaceAll("&amp;", "&"));
  }
  if (dependencies.size === assets.length) throw new Error("Missing scripts");
  const cache = await caches.open(name);
  await cache.addAll([...dependencies]);
  await cache.put("/downloads", response);
  await self.skipWaiting();
}

self.addEventListener("install", event => event.waitUntil(installShell()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== name) await caches.delete(key);
  }
  await self.clients.claim();
})()));

// Serve only local audio to the controlling app. Safari probes a short range
// before requesting the rest of a file, including while disconnected.
function savedBlob(id) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("liquid-glass-offline-v1");
    open.onupgradeneeded = () => open.transaction.abort(); // The app owns the schema.
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const read = db.transaction("blobs").objectStore("blobs").get(id);
        read.onsuccess = () => resolve(read.result?.blob);
        read.onerror = () => reject(read.error);
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

async function serveAudio(request, id) {
  const blob = await savedBlob(id).catch(() => null);
  if (!blob?.size) return new Response(null, { status: 404 });
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "no-store",
    "Content-Type": blob.type.startsWith("audio/") ? blob.type : "audio/mpeg",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": String(blob.size),
  });
  if (request.method === "HEAD") return new Response(null, { headers });
  const range = request.headers.get("Range");
  if (!range) return new Response(blob, { headers });
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match || (!match[1] && !match[2])) return new Response(null, {
    status: 416, headers: { "Content-Range": "bytes */" + blob.size },
  });
  const start = match[1] ? Number(match[1]) : Math.max(0, blob.size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), blob.size - 1) : blob.size - 1;
  if (start > end) return new Response(null, {
    status: 416, headers: { "Content-Range": "bytes */" + blob.size },
  });
  headers.set("Content-Range", `bytes ${start}-${end}/${blob.size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(blob.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const audio = /^\/offline-audio\/((?:lumina|local)-[a-z0-9-]+)$/.exec(url.pathname);
  if (audio && (request.method === "GET" || request.method === "HEAD")) {
    event.respondWith(serveAudio(request, audio[1]));
    return;
  }
  if (request.method !== "GET") return;
  if (request.mode === "navigate" && ["/", "/downloads"].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(name);
      return (await cache.match("/downloads")) || Response.error();
    }));
  } else if (url.pathname.startsWith("/_next/static/") || assets.includes(url.pathname)) {
    event.respondWith(caches.open(name).then(async cache =>
      (await cache.match(request)) || fetch(request)
    ));
  }
});
