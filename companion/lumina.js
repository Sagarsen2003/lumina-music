// This content script runs only on Lumina's production origin. Use a local
// random account identifier so the extension never needs a Google email.
function send(action, account) {
  const result = data => window.dispatchEvent(new CustomEvent("lumina-music-result", {
    detail: { ...data, account },
  }));
  if (action !== "disconnect") result({ status: "checking" });
  chrome.runtime.sendMessage({ account, action })
    .then(data => result(data || { status: "unavailable" }))
    .catch(() => result({ status: "unavailable" }));
}

document.addEventListener("click", event => {
  const button = event.target.closest("button[data-music-action]");
  if (!button || !event.isTrusted) return;
  const { musicAction, account } = button.dataset;
  if (["connect", "disconnect", "refresh"].includes(musicAction)) send(musicAction, account);
}, true);
window.addEventListener("lumina-music-check", event => send(event.detail.fresh ? "refresh" : "check", event.detail.account));
window.dispatchEvent(new Event("lumina-music-ready"));
