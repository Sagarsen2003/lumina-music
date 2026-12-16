"use client";

import type { Settings } from "./library-merge";

const keys = {
  theme: "lumina:theme",
  opacity: "liquid-glass-music:glass-alpha:v1",
  dsp: "liquid-glass-music:audio-dsp:v1",
};
type Setting = keyof Settings;
let active = "guest";

function key(name: Setting, profile: string) {
  return keys[name] + (profile === "guest" ? "" : ":" + profile);
}

export function readSetting(name: Setting, profile = active) {
  return localStorage.getItem(key(name, profile));
}

function refresh() {
  try {
    document.documentElement.dataset.theme = readSetting("theme") === "dark" ? "dark" : "light";
  } catch { /* Storage may be unavailable in private browsing. */ }
  window.dispatchEvent(new Event("lumina-theme"));
  window.dispatchEvent(new Event("lumina-settings"));
}

export function selectSettings(profile: string) {
  active = profile;
  refresh();
  const changed = (event: StorageEvent) => {
    if (!event.key || (Object.keys(keys) as Setting[]).some(name => event.key === key(name, active))) refresh();
  };
  window.addEventListener("storage", changed);
  return () => window.removeEventListener("storage", changed);
}

export function writeSetting(name: Setting, value: string) {
  localStorage.setItem(key(name, active), value);
  window.dispatchEvent(new Event("lumina-settings"));
}

export function readSettings(profile: string): Settings {
  const theme = readSetting("theme", profile);
  const opacity = readSetting("opacity", profile);
  const dsp = readSetting("dsp", profile);
  return {
    theme: theme === "light" || theme === "dark" ? theme : undefined,
    opacity: opacity ? Number(opacity) : undefined,
    dsp: dsp ? JSON.parse(dsp) : undefined,
  };
}

export function restoreSettings(profile: string, settings: Settings) {
  for (const name of Object.keys(keys) as Setting[]) {
    const value = settings[name];
    const storageKey = key(name, profile);
    if (value === undefined) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, name === "dsp" ? JSON.stringify(value) : String(value));
  }
  if (active === profile) refresh();
}
