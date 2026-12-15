"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLibrary } from "@/context/LibraryContext";
import type { Track } from "@/types/music";

interface Snapshot {
  account: string;
  status: string;
  history: Track[];
  picks: Track[];
  updated: number;
}

const empty: Snapshot = { account: "", status: "absent", history: [], picks: [], updated: 0 };
const MusicSync = createContext(empty);
export const useMusicSync = () => useContext(MusicSync);

// Only accept a bounded set of public song metadata. Never use URLs supplied
// by another page for artwork, playback or navigation.
function parseTracks(rows: unknown, limit: number): Track[] {
  if (!Array.isArray(rows)) return [];
  const tracks: Track[] = [];
  for (const row of rows.slice(0, limit)) {
    if (typeof row?.videoId !== "string" || !/^[\w-]{11}$/.test(row.videoId) ||
        typeof row.title !== "string" || !row.title.trim() || typeof row.artist !== "string") continue;
    tracks.push({
      videoId: row.videoId,
      title: row.title.slice(0, 250),
      artist: row.artist.slice(0, 150),
      source: "ytmusic",
      durationLabel: "",
      durationSeconds: 0,
      thumbnail: "https://i.ytimg.com/vi/" + row.videoId + "/hqdefault.jpg",
    });
  }
  return tracks;
}

export function MusicSyncProvider({ children }: { children: ReactNode }) {
  const { userProfile } = useLibrary();
  const scope = userProfile?.email?.toLowerCase();
  const [state, setState] = useState({ scope: "", snapshot: empty });

  useEffect(() => {
    if (!scope) return;
    // Keep the pairing ID stable across sign-ins without sharing user identity.
    const idKey = "lumina:companion-id:" + scope;
    let account: string;
    try {
      account = localStorage.getItem(idKey) || crypto.randomUUID();
      localStorage.setItem(idKey, account);
    } catch { return; }
    const cacheKey = "lumina:companion-data:" + account;
    let snapshot = { ...empty, account };
    let fresh = false;
    try {
      fresh = Date.now() - Number(sessionStorage.getItem("lumina:oauth-start")) < 15 * 60_000;
    } catch { /* session storage can be disabled */ }
    const receive = (event: Event) => {
      const data = (event as CustomEvent).detail;
      if (!data || data.account !== account || typeof data.status !== "string") return;
      if (fresh) {
        fresh = false;
        try { sessionStorage.removeItem("lumina:oauth-start"); } catch { /* optional */ }
      }
      if (data.status === "synced" || data.status === "cached") {
        let source = data;
        if (data.status === "cached") {
          try { source = JSON.parse(localStorage.getItem(cacheKey) || "null"); }
          catch { source = null; }
        }
        snapshot = {
          account,
          updated: Number(source?.updated) || 0,
          history: parseTracks(source?.history, 36),
          picks: parseTracks(source?.picks, 16),
          status: source ? "synced" : "empty",
        };
        try { localStorage.setItem(cacheKey, JSON.stringify(snapshot)); } catch { /* Memory only. */ }
      } else if (["off", "changed", "signin", "empty"].includes(data.status)) {
        snapshot = { ...empty, account, status: data.status };
        try { localStorage.removeItem(cacheKey); } catch { /* Memory only. */ }
      } else {
        snapshot = { ...snapshot, status: data.status };
      }
      setState({ scope, snapshot });
    };
    const check = () => {
      if (document.visibilityState === "visible") {
        window.dispatchEvent(new CustomEvent("lumina-music-check", { detail: { account, fresh } }));
      }
    };
    window.addEventListener("lumina-music-result", receive);
    window.addEventListener("lumina-music-ready", check);
    document.addEventListener("visibilitychange", check);
    check();
    return () => {
      window.removeEventListener("lumina-music-result", receive);
      window.removeEventListener("lumina-music-ready", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [scope]);

  return <MusicSync.Provider value={scope === state.scope ? state.snapshot : empty}>
    {children}
  </MusicSync.Provider>;
}

export function MusicSyncSettings() {
  const { account, status, history, picks, updated } = useMusicSync();
  const waiting = status === "checking";
  const paired = status === "synced";
  const messages: Record<string, string> = {
    absent: "Automatic history and Quick picks need the desktop Chrome or Edge companion.",
    off: "Sign in to the same account here and on YouTube Music. Sync opens two background YouTube Music tabs on sign-in and when you return after 15 minutes. Track titles, artists and IDs are shared with Lumina.",
    checking: "Checking YouTube Music...",
    signin: "Sign in to YouTube Music in this browser, then try again.",
    changed: "YouTube profile changed. Switch back or disconnect before pairing again.",
    empty: "No tracks found. Check that History and Quick picks are visible on YouTube Music.",
    busy: "Another tab is syncing. Try again shortly.",
    unavailable: "Could not read the music pages. Try again.",
  };
  const action = paired ? "refresh" : "connect";
  return (
    <div className="space-y-2 rounded-xl bg-[var(--wash)] px-3 py-3 text-xs">
      <h3 className="font-semibold">YouTube Music history &amp; Quick picks</h3>
      <p role="status" className="text-secondary leading-relaxed">
        {paired
          ? `${history.length} recent ${history.length === 1 ? "track" : "tracks"} / ${picks.length} Quick picks. Updated ${new Date(updated).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}.`
          : messages[status] || messages.unavailable}
      </p>
      {status === "absent" ? (
        <details>
          <summary className="font-semibold cursor-pointer">Set up automatic sync</summary>
          <ol className="list-decimal pl-4 space-y-1.5 mt-2 leading-relaxed">
            <li><a href="/lumina-companion.zip" download className="underline">Download the companion</a> and extract the ZIP.</li>
            <li>Open Manage extensions in desktop Chrome or Edge. Enable Developer mode, choose Load unpacked and select the extracted folder.</li>
            <li>Sign in to <a href="https://music.youtube.com/" target="_blank" rel="noreferrer" className="underline">YouTube Music</a> in this browser. Reload Lumina and enable sync here.</li>
          </ol>
        </details>
      ) : (
        <div className="flex items-center gap-3">
          {status !== "changed" && <button type="button" disabled={waiting}
            data-account={account} data-music-action={action}
            className="liquid-glass-pill flex-1 py-2 rounded-full font-medium disabled:opacity-60">
            {paired ? "Refresh music" : "Enable automatic sync"}
          </button>}
          {status !== "off" && <button type="button" data-account={account} data-music-action="disconnect"
            className="py-2 text-secondary hover:underline">Disconnect</button>}
        </div>
      )}
    </div>
  );
}
