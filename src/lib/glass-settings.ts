"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

const GLASS_OPACITY_KEY = "liquid-glass-music:glass-alpha:v1";
const DEFAULT_OPACITY_PCT = 100;
const MIN_OPACITY_PCT = 15;
const MAX_OPACITY_PCT = 120;

const listeners = new Set<() => void>();
let memo: { raw: string | null; value: number } = {
  raw: null,
  value: DEFAULT_OPACITY_PCT,
};

function clampOpacityPct(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_OPACITY_PCT;
  return Math.max(MIN_OPACITY_PCT, Math.min(MAX_OPACITY_PCT, Math.round(val)));
}

function getOpacitySnapshot(): number {
  if (typeof window === "undefined") return DEFAULT_OPACITY_PCT;
  try {
    const raw = window.localStorage.getItem(GLASS_OPACITY_KEY);
    if (raw === memo.raw) return memo.value;
    if (!raw) {
      memo = { raw, value: DEFAULT_OPACITY_PCT };
      return DEFAULT_OPACITY_PCT;
    }
    const parsed = clampOpacityPct(Number(raw));
    memo = { raw, value: parsed };
    return parsed;
  } catch {
    return DEFAULT_OPACITY_PCT;
  }
}

function getServerOpacitySnapshot(): number {
  return DEFAULT_OPACITY_PCT;
}

function subscribeOpacity(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === GLASS_OPACITY_KEY) listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function applyRootGlassAlpha(pct: number): void {
  if (typeof document === "undefined") return;
  document.documentElement.style.setProperty(
    "--glass-alpha",
    (clampOpacityPct(pct) / 100).toFixed(2)
  );
}

/**
 * Global Liquid Glass transparency/opacity preference (15% - 120%) synced
 * directly to CSS `--glass-alpha` for 120fps zero-rerender compositing.
 */
export function useGlassOpacity() {
  const opacityPct = useSyncExternalStore(
    subscribeOpacity,
    getOpacitySnapshot,
    getServerOpacitySnapshot
  );

  useEffect(() => {
    applyRootGlassAlpha(opacityPct);
  }, [opacityPct]);

  const setOpacityPct = useCallback((nextPct: number) => {
    const clamped = clampOpacityPct(nextPct);
    applyRootGlassAlpha(clamped);
    try {
      const serialized = String(clamped);
      memo = { raw: serialized, value: clamped };
      window.localStorage.setItem(GLASS_OPACITY_KEY, serialized);
    } catch {
      memo = { raw: null, value: clamped };
    }
    for (const listener of listeners) {
      listener();
    }
  }, []);

  return {
    opacityPct,
    minPct: MIN_OPACITY_PCT,
    maxPct: MAX_OPACITY_PCT,
    defaultPct: DEFAULT_OPACITY_PCT,
    setOpacityPct,
  };
}
