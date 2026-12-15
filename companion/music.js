// Only inspect rendered song links. No page scripts, private APIs or login data.
const clean = node => (node?.textContent || "").trim().replace(/\s+/g, " ");
const visible = node => node.getClientRects().length > 0;

function songs(container, limit) {
  const found = new Map();
  const rows = container.querySelectorAll(
    "ytmusic-responsive-list-item-renderer, ytmusic-two-row-item-renderer"
  );
  for (const row of rows) {
    if (!visible(row)) continue;
    const anchor = row.querySelector('a[href*="watch?v="], a[href*="watch?"][href*="&v="]');
    const image = row.querySelector('img[src*="/vi/"], img[src*="/vi_webp/"]');
    const videoId = (anchor && new URL(anchor.href).searchParams.get("v"))
      || image?.src.match(/\/vi(?:_webp)?\/([\w-]{11})\//)?.[1];
    if (!videoId || !/^[\w-]{11}$/.test(videoId) || found.has(videoId)) continue;
    const title = clean(row.querySelector(".title, #video-title")) || clean(anchor);
    if (!title) continue;
    const byline = row.querySelector(".secondary-flex-columns yt-formatted-string, .subtitle, #subtitle, .flex-column:nth-child(2)");
    const artist = clean(row.querySelector('a[href*="channel/"], a[href*="browse/UC"]'))
      || clean(byline).split(/\s+[•·]\s+/)[0] || "YouTube Music";
    found.set(videoId, { videoId, title: title.slice(0, 250), artist: artist.slice(0, 150) });
    if (found.size === limit) break;
  }
  return [...found.values()];
}

function quickPicks() {
  for (const shelf of document.querySelectorAll("ytmusic-carousel-shelf-renderer, ytmusic-shelf-renderer")) {
    if (!visible(shelf)) continue;
    const header = clean(shelf.querySelector("ytmusic-carousel-shelf-basic-header-renderer, .header, #header, h2, #title"));
    if (/quick picks|choix rapides|selecciones rápidas|schnellauswahl|escolhas rápidas|त्वरित चयन|কুইক পিক/i.test(header)) {
      return songs(shelf, 16);
    }
  }
  return [];
}

async function readShelf(path) {
  if (location.pathname !== path) return { error: "navigation" };
  const avatar = document.querySelector(
    "ytmusic-settings-button img, ytmusic-nav-bar #avatar-btn img, ytmusic-nav-bar img.yt-img-shadow"
  );
  if (!avatar?.src || !visible(avatar) || !avatar.src.startsWith("https://")) {
    return { error: "signin" };
  }
  // A change of YouTube profile pauses the link instead of mixing libraries.
  const picture = new URL(avatar.src).pathname.split("=")[0];
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(picture));
  const profile = Array.from(new Uint8Array(digest)).join(".");
  const tracks = path === "/" ? quickPicks() : songs(document.querySelector("ytmusic-browse-response") || document, 36);
  return { profile, tracks };
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || message.action !== "read") return;
  readShelf(message.path).then(respond, () => respond({ error: "unavailable" }));
  return true;
});
