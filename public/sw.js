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

self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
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
