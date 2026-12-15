const lumina = "https://lumina-music-seven.vercel.app";
const music = "https://music.youtube.com";
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const managed = new Set();
chrome.tabs.onActivated.addListener(({ tabId }) => managed.delete(tabId));
chrome.tabs.onRemoved.addListener(tabId => managed.delete(tabId));

async function readPage(path, windowId) {
  const tab = await chrome.tabs.create({ url: music + path, active: false, windowId });
  managed.add(tab.id);
  let last = { error: "unavailable" };
  let previous = "";
  try {
    for (let i = 0; i < 30 && managed.has(tab.id); i++) {
      await delay(600);
      const result = await chrome.tabs.sendMessage(tab.id, { action: "read", path }).catch(() => null);
      if (!result) continue;
      last = result;
      if (!result.tracks?.length) continue;
      const ids = result.tracks.map(item => item.videoId).join(",");
      if (ids === previous) return result;
      previous = ids;
    }
    return managed.has(tab.id) ? last : { error: "navigation" };
  } finally {
    // Never close an existing tab or one taken over by the user.
    const current = await chrome.tabs.get(tab.id).catch(() => null);
    if (managed.delete(tab.id) && current && !current.active) {
      await chrome.tabs.remove(tab.id).catch(() => {});
    }
  }
}

let running = false;
let generation = 0;
async function handle({ action, account }, tab) {
  if (!/^[a-f0-9-]{36}$/.test(account)) return;
  const { link } = await chrome.storage.local.get("link");
  const linked = link?.account === account;
  if (action === "disconnect") {
    generation++;
    if (linked) await chrome.storage.local.remove("link");
    return { status: "off" };
  }
  if (!linked && action !== "connect") return { status: "off" };
  if (action === "check" && Date.now() - link.updated < 15 * 60_000) {
    return { status: "cached" };
  }
  if (running) return { status: "busy" };
  running = true;
  const start = generation;
  try {
    const [recent, picks] = await Promise.all([
      readPage("/history", tab.windowId), readPage("/", tab.windowId),
    ]);
    if (start !== generation) return { status: "off" };
    const profile = recent.profile || picks.profile;
    if (!profile) return { status: "signin" };
    if ((recent.profile && picks.profile && recent.profile !== picks.profile) ||
        (linked && link.profile !== profile)) return { status: "changed" };
    if (!recent.tracks?.length && !picks.tracks?.length) return { status: "empty" };
    const updated = Date.now();
    await chrome.storage.local.set({ link: { profile, account, updated } });
    return { status: "synced", updated, history: recent.tracks || [], picks: picks.tracks || [] };
  } finally {
    running = false;
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id || sender.origin !== lumina || !sender.tab ||
      sender.frameId !== 0 || !["check", "refresh", "connect", "disconnect"].includes(message.action)) return;
  handle(message, sender.tab).then(respond, () => respond({ status: "unavailable" }));
  return true;
});
