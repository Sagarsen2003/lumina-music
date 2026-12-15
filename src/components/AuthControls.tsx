"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { youtubeAuthorization } from "@/lib/google-permissions";
import { signIn } from "next-auth/react";
import {
  AudioLines,
  Check,
  Copy,
  Droplets,
  KeyRound,
  Loader2,
  LogOut,
  RefreshCw,
  Sparkles,
  User,
  X,
} from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { MusicSyncSettings } from "./MusicSync";
import { useLibrary } from "@/context/LibraryContext";
import { useGlassOpacity } from "@/lib/glass-settings";
import { ArtworkImage } from "@/components/ui/LiquidGlass";

interface AppearanceAndPlaybackControlsProps {
  opacityPct: number;
  minPct: number;
  maxPct: number;
  defaultPct: number;
  onChangeOpacity: (pct: number) => void;
  crossfadeEnabled: boolean;
  crossfadeSeconds: number;
  onToggleCrossfade: () => void;
  onChangeCrossfadeSeconds: (sec: number) => void;
  className?: string;
}

/**
 * Shared appearance (website opacity) and Apple Music-style song crossfade
 * controls rendered inside the account dropdown and compact header popover.
 */
function AppearanceAndPlaybackControls({
  opacityPct,
  minPct,
  maxPct,
  defaultPct,
  onChangeOpacity,
  crossfadeEnabled,
  crossfadeSeconds,
  onToggleCrossfade,
  onChangeCrossfadeSeconds,
  className = "",
}: AppearanceAndPlaybackControlsProps) {
  const opacityRange = Math.max(1, maxPct - minPct);
  const opacityFillPct = Math.max(
    0,
    Math.min(100, ((opacityPct - minPct) / opacityRange) * 100)
  );
  const crossfadeFillPct = Math.max(
    0,
    Math.min(100, ((crossfadeSeconds - 1) / 11) * 100)
  );

  return (
    <div className={className}>
      {/* Website Transparency / Opacity Slider */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-medium text-ink">
            <Droplets className="w-3.5 h-3.5 text-sky-800" />
            <span>Website Opacity</span>
          </span>
          <span className="text-xs font-mono tabular-nums text-sky-800">
            {opacityPct}%
          </span>
        </div>

        <div className="relative flex items-center h-5">
          <div className="w-full h-1.5 rounded-full bg-[var(--track)] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-500 to-sky-700"
              style={{ width: `${opacityFillPct}%` }}
            />
          </div>
          <input
            type="range"
            min={minPct}
            max={maxPct}
            step={1}
            value={opacityPct}
            onChange={(e) => onChangeOpacity(Number(e.target.value))}
            aria-label="Website transparency and opacity"
            className="glass-range absolute inset-0 w-full"
          />
        </div>

        <div className="flex items-center justify-between gap-1.5">
          {[
            { label: "Clear", val: 35 },
            { label: "Soft", val: 70 },
            { label: "Default", val: defaultPct },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => onChangeOpacity(preset.val)}
              className={`flex-1 py-1 rounded-full text-[11px] font-medium transition-colors cursor-pointer border ${
                opacityPct === preset.val
                  ? "bg-white/20 text-ink border-white/35"
                  : "bg-white/[0.06] text-secondary border-white/10 hover:bg-white/12 hover:text-ink"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Apple Music-style Song Crossfade Control */}
      <div className="pt-2.5 border-t border-white/10 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 text-xs font-medium text-ink">
            <AudioLines className="w-3.5 h-3.5 text-rose-800" />
            <span>Song Crossfade</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono tabular-nums text-secondary">
              {crossfadeEnabled ? `${crossfadeSeconds}s` : "Off"}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={crossfadeEnabled}
              aria-label="Toggle Song Crossfade"
              onClick={onToggleCrossfade}
              className={`relative w-9 h-5 rounded-full transition-colors cursor-pointer border ${
                crossfadeEnabled
                  ? "bg-emerald-500/80 border-emerald-300/60"
                  : "bg-black/15 border-white/40"
              }`}
            >
              <span
                className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                  crossfadeEnabled ? "translate-x-4" : "translate-x-0.5"
                }`}
              />
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <div className="relative flex items-center h-5">
            <div className="w-full h-1.5 rounded-full bg-[var(--track)] overflow-hidden">
              <div
                className={`h-full rounded-full transition-opacity ${
                  crossfadeEnabled
                    ? "bg-gradient-to-r from-rose-400 to-emerald-400"
                    : "bg-black/20"
                }`}
                style={{ width: `${crossfadeFillPct}%` }}
              />
            </div>
            <input
              type="range"
              min={1}
              max={12}
              step={1}
              value={crossfadeSeconds}
              onChange={(e) => onChangeCrossfadeSeconds(Number(e.target.value))}
              aria-label="Song crossfade duration in seconds"
              className="glass-range absolute inset-0 w-full"
            />
          </div>
          <div className="flex items-center justify-between text-[10px] text-muted font-mono">
            <span>1s</span>
            <span>6s</span>
            <span>12s</span>
          </div>
        </div>
      </div>
    </div>
  );
}

interface AuthControlsProps {
  isSyncingLive?: boolean;
  onSyncLiveNow?: () => void;
}

export function AuthControls({
  isSyncingLive = false,
  onSyncLiveNow,
}: AuthControlsProps = {}) {
  const {
    userProfile,
    authLoading,
    isAuthenticated,
    ytmConnected,
    isSyncing,
    syncIncomplete,
    lastSyncedAt,
    subscribedArtists,
    syncedLikedSongs,
    syncedPlaylists,
    refreshSync,
    signOutAccount,
  } = useLibrary();
  const {
    crossfadeEnabled,
    crossfadeSeconds,
    toggleCrossfade,
    setCrossfadeSeconds,
  } = useAudio();

  const [menuOpen, setMenuOpen] = useState(false);
  const oauthConfiguredRef = useRef<boolean | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [setupModalOpen, setSetupModalOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [copiedRedirect, setCopiedRedirect] = useState(false);
  const { opacityPct, minPct, maxPct, defaultPct, setOpacityPct } =
    useGlassOpacity();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const errCode = url.searchParams.get("error");
    if (!errCode) return;
    const messages: Record<string, string> = {
      AccessDenied: "Google Sign-In was denied or canceled.",
      OAuthSignin: "Unable to start Google Sign-In. Check OAuth configuration.",
      OAuthCallback: "Google Sign-In callback failed. Please try again.",
      OAuthAccountNotLinked: "Use the same sign-in method linked to this account.",
      Configuration: "Google OAuth server configuration error.",
    };
    const timer = window.setTimeout(() => {
      setAuthNotice(messages[errCode] ?? `Sign-in failed (${errCode}).`);
      url.searchParams.delete("error");
      window.history.replaceState({}, "", url.toString());
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const checkAuthStatus = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/status", { cache: "no-store" });
      if (!res.ok) return true;
      const data = (await res.json()) as { configured?: boolean };
      const configured = Boolean(data.configured);
      oauthConfiguredRef.current = configured;
      return configured;
    } catch {
      return true;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { configured?: boolean } | null) => {
        if (!cancelled && data && typeof data.configured === "boolean") {
          oauthConfiguredRef.current = data.configured;
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const handleGoogleSignIn = useCallback(async (connectYouTube = false) => {
    if (signingIn) return;
    setMenuOpen(false);
    setAuthNotice(null);
    setSigningIn(true);

    let resetTimer: number | null = null;
    try {
      const configured =
        oauthConfiguredRef.current !== null
          ? oauthConfiguredRef.current
          : await checkAuthStatus();
      if (!configured) {
        setSetupModalOpen(true);
        setSigningIn(false);
        return;
      }
      resetTimer = window.setTimeout(() => {
        setSigningIn(false);
      }, 6000);
      // Ask an already paired companion for a fresh snapshot on OAuth return.
      try { sessionStorage.setItem("lumina:oauth-start", String(Date.now())); } catch { /* optional */ }
      const result = (await signIn(
        "google",
        { callbackUrl: window.location.href },
        connectYouTube ? youtubeAuthorization : undefined
      )) as { error?: string } | undefined;
      if (result?.error) {
        window.clearTimeout(resetTimer);
        setAuthNotice(`Sign-in error: ${result.error}`);
        setSigningIn(false);
      }
    } catch {
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      setAuthNotice("Unable to connect to Google Sign-In. Please try again.");
      setSigningIn(false);
    }
  }, [checkAuthStatus, signingIn]);

  useEffect(() => {
    const onTriggerLogin = () => setMenuOpen(true);
    window.addEventListener("trigger-google-oauth", onTriggerLogin);
    return () => {
      window.removeEventListener("trigger-google-oauth", onTriggerLogin);
    };
  }, []);

  const redirectUri =
    typeof window !== "undefined"
      ? `${window.location.origin}/api/auth/callback/google`
      : "http://localhost:3000/api/auth/callback/google";

  const copyRedirectUri = () => {
    if (typeof navigator === "undefined" || !navigator.clipboard) return;
    void navigator.clipboard.writeText(redirectUri).then(() => {
      setCopiedRedirect(true);
      window.setTimeout(() => setCopiedRedirect(false), 1800);
    });
  };

  const hasActiveCloudSync = ytmConnected || isAuthenticated;
  const syncBusy = isSyncing || isSyncingLive;

  const totals = [
    [syncedLikedSongs.length, "like"],
    [syncedPlaylists.length, "playlist"],
    [subscribedArtists.length, "subscription"],
  ].map(([count, name]) => `${count} ${name}${count === 1 ? "" : "s"}`).join(" / ");

  const syncCard = (
    <div data-testid="live-sync-badge" className="px-3 py-2 rounded-xl bg-white/5 space-y-2 text-xs">
      <p className="text-secondary leading-relaxed">
        {hasActiveCloudSync
          ? syncIncomplete
            ? "Some YouTube data could not refresh. Try syncing again or reconnect your account."
            : syncBusy || !lastSyncedAt
              ? "Syncing your YouTube library..."
              : totals
          : "Optional read-only access to your YouTube playlists, likes and subscriptions. Google has not verified this permission yet."}
      </p>
      <button
        type="button"
        disabled={syncBusy || signingIn}
        onClick={() => {
          if (!hasActiveCloudSync) {
            void handleGoogleSignIn(true);
            return;
          }
          if (onSyncLiveNow) onSyncLiveNow();
          else void refreshSync();
        }}
        className="liquid-glass-pill flex items-center justify-center gap-2 w-full py-2 rounded-xl text-ink font-medium cursor-pointer"
      >
        <RefreshCw size={14} className={syncBusy ? "animate-spin" : ""} />
        {hasActiveCloudSync ? "Sync YouTube Library" : "Connect YouTube library"}
      </button>
      {hasActiveCloudSync && syncIncomplete && (
        <button type="button" onClick={() => void handleGoogleSignIn(true)}
          className="w-full text-center text-xs font-semibold hover:underline">Reconnect YouTube</button>
      )}
    </div>
  );

  return (
    <div className="relative">
      {authNotice && (
        <div
          role="alert"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[65] max-w-[min(calc(100vw-2rem),28rem)] liquid-glass-elevated border border-rose-400/35 px-3.5 py-2 rounded-full flex items-center gap-2 text-xs text-rose-800 shadow-2xl tab-fade-in"
        >
          <span className="truncate">{authNotice}</span>
          <button
            type="button"
            onClick={() => setAuthNotice(null)}
            aria-label="Dismiss sign-in notice"
            className="p-0.5 rounded-full hover:bg-white/15 text-secondary hover:text-ink cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {authLoading ? (
        <div className="liquid-glass-pill music-round grid text-xs">
          <Loader2 size={16} className="animate-spin" aria-label="Checking account" />
        </div>
      ) : userProfile ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Account and settings"
            aria-expanded={menuOpen}
            className="liquid-glass-pill music-round grid"
          >
            {userProfile.image ? (
              <ArtworkImage
                src={userProfile.image}
                alt={userProfile.name || "Google Profile"}
                className="w-7 h-7 border border-white/25 shrink-0"
                roundedClass="rounded-full"
              />
            ) : (
              <span className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <User className="w-3.5 h-3.5" />
              </span>
            )}
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className="account-menu fixed z-40 w-[min(calc(100vw-1.5rem),18.5rem)] max-h-[min(78dvh,480px)] overflow-y-auto glass-scroll liquid-glass-menu rounded-2xl p-2 shadow-2xl space-y-1.5 tab-fade-in"
              >
                <div className="flex items-center gap-2.5 px-3 py-2 border-b border-white/10">
                  {userProfile.image ? (
                    <ArtworkImage
                      src={userProfile.image}
                      alt={userProfile.name || "Google Profile"}
                      className="w-9 h-9 border border-white/25 shrink-0"
                      roundedClass="rounded-full"
                    />
                  ) : (
                    <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4 text-ink" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-ink truncate">
                      {userProfile.name || "Google Account"}
                    </div>
                    {userProfile.email && (
                      <div className="text-[11px] text-muted truncate">
                        {userProfile.email}
                      </div>
                    )}
                  </div>
                </div>

                <MusicSyncSettings />
                {syncCard}

                <AppearanceAndPlaybackControls
                  opacityPct={opacityPct}
                  minPct={minPct}
                  maxPct={maxPct}
                  defaultPct={defaultPct}
                  onChangeOpacity={setOpacityPct}
                  crossfadeEnabled={crossfadeEnabled}
                  crossfadeSeconds={crossfadeSeconds}
                  onToggleCrossfade={toggleCrossfade}
                  onChangeCrossfadeSeconds={setCrossfadeSeconds}
                  className="px-3 py-2.5 my-1 rounded-xl bg-white/[0.05] border border-white/10 space-y-2.5"
                />

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void signOutAccount();
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-rose-800 hover:bg-white/12 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>

                <div className="px-3 pt-1.5 pb-0.5 border-t border-white/10 flex items-center justify-between text-[10px] text-muted">
                  <Link
                    href="/privacy"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-ink transition-colors"
                  >
                    Privacy Policy
                  </Link>
                  <Link
                    href="/terms"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-ink transition-colors"
                  >
                    Terms
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-label="Sign in with Google and settings"
            title="Sign in with Google and settings"
            className="liquid-glass-pill music-round grid"
          >
            {signingIn ? <Loader2 size={17} className="animate-spin" /> : <User size={18} />}
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className="account-menu fixed z-40 w-[min(calc(100vw-1.5rem),18.5rem)] max-h-[min(78dvh,480px)] overflow-y-auto glass-scroll liquid-glass-menu rounded-2xl p-2.5 shadow-2xl space-y-2 tab-fade-in"
              >
                <div className="px-2 pt-1">
                  <h2 className="font-semibold text-base tracking-tight">Your music on Lumina</h2>
                  <p className="text-xs text-secondary leading-relaxed mt-1">
                    Bring your YouTube likes, playlists and subscriptions into Home with read-only access.
                    Google may show an unverified app warning.
                  </p>
                </div>
                <button type="button" onClick={() => void handleGoogleSignIn(true)}
                  disabled={signingIn}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-[var(--ink)] text-[var(--page)] py-3 px-2 text-xs font-semibold">
                  <RefreshCw size={15} /> Sign in with Google &amp; sync YouTube
                </button>
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={signingIn}
                  className="w-full liquid-glass-pill specular-shine px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-ink hover:bg-white/15 transition-colors cursor-pointer disabled:opacity-70"
                >
                  {signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 text-rose-800 animate-spin shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-rose-800 shrink-0" />
                  )}
                  <span>
                    {signingIn ? "Redirecting to Google…" : "Sign in with Google"}
                  </span>
                </button>

                <p className="text-xs text-secondary leading-relaxed px-2">
                  Basic sign-in uses only your name, email and profile photo. Automatic YouTube Music history requires the desktop companion.
                </p>

                <AppearanceAndPlaybackControls
                  opacityPct={opacityPct}
                  minPct={minPct}
                  maxPct={maxPct}
                  defaultPct={defaultPct}
                  onChangeOpacity={setOpacityPct}
                  crossfadeEnabled={crossfadeEnabled}
                  crossfadeSeconds={crossfadeSeconds}
                  onToggleCrossfade={toggleCrossfade}
                  onChangeCrossfadeSeconds={setCrossfadeSeconds}
                  className="px-3 py-2.5 rounded-xl bg-white/[0.05] border border-white/10 space-y-2.5"
                />

                <div className="px-3 pt-1.5 pb-0.5 border-t border-white/10 flex items-center justify-between text-[10px] text-muted">
                  <Link
                    href="/privacy"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-ink transition-colors"
                  >
                    Privacy Policy
                  </Link>
                  <Link
                    href="/terms"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-ink transition-colors"
                  >
                    Terms
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {setupModalOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Configure Google OAuth"
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/65 backdrop-blur-md"
            onClick={() => setSetupModalOpen(false)}
          >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto glass-scroll liquid-glass-menu rounded-3xl p-5 sm:p-6 shadow-2xl border border-white/15 space-y-4 text-ink"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center">
                  <KeyRound className="w-4.5 h-4.5 text-rose-800" />
                </span>
                <div>
                  <h3 className="text-base font-bold">
                    Google OAuth Not Configured
                  </h3>
                  <p className="text-xs text-muted">
                    Add your Google Cloud OAuth credentials to enable login
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSetupModalOpen(false)}
                aria-label="Close setup instructions"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2 text-xs text-ink leading-relaxed">
              <p>
                1. For optional library sync, enable <strong>YouTube Data API v3</strong> in Google
                Cloud Console and create a Web Application OAuth client with scope{" "}
                <code className="px-1 py-0.5 rounded bg-[var(--wash)] text-rose-800">
                  youtube.readonly
                </code>
                .
              </p>
              <p>2. Add this Authorized Redirect URI:</p>
              <div className="flex items-center gap-2 rounded-xl bg-[var(--wash)] border border-white/10 px-2.5 py-2">
                <code className="text-[11px] text-sky-800 truncate flex-1">
                  {redirectUri}
                </code>
                <button
                  type="button"
                  onClick={copyRedirectUri}
                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedRedirect ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-800" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p>
                3. Set{" "}
                <code className="px-1 py-0.5 rounded bg-[var(--wash)] text-ink">
                  GOOGLE_CLIENT_ID
                </code>
                ,{" "}
                <code className="px-1 py-0.5 rounded bg-[var(--wash)] text-ink">
                  GOOGLE_CLIENT_SECRET
                </code>
                ,{" "}
                <code className="px-1 py-0.5 rounded bg-[var(--wash)] text-ink">
                  NEXTAUTH_SECRET
                </code>
                , and{" "}
                <code className="px-1 py-0.5 rounded bg-[var(--wash)] text-ink">
                  NEXTAUTH_URL
                </code>{" "}
                in your environment variables and restart.
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setSetupModalOpen(false)}
                className="px-4 py-2 rounded-full bg-white text-black text-xs font-semibold hover:bg-white/90 cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>,
          document.body
        )}
    </div>
  );
}
