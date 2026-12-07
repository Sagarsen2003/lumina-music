"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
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
          <span className="flex items-center gap-2 text-xs font-medium text-white/90">
            <Droplets className="w-3.5 h-3.5 text-sky-300" />
            <span>Website Opacity</span>
          </span>
          <span className="text-xs font-mono tabular-nums text-sky-300">
            {opacityPct}%
          </span>
        </div>

        <div className="relative flex items-center h-5">
          <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 to-white"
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
                  ? "bg-white/20 text-white border-white/35"
                  : "bg-white/[0.06] text-white/75 border-white/10 hover:bg-white/12 hover:text-white"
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
          <span className="flex items-center gap-2 text-xs font-medium text-white/90">
            <AudioLines className="w-3.5 h-3.5 text-rose-400" />
            <span>Song Crossfade</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-mono tabular-nums text-white/70">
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
                  : "bg-white/15 border-white/20"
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
            <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className={`h-full rounded-full transition-opacity ${
                  crossfadeEnabled
                    ? "bg-gradient-to-r from-rose-400 to-emerald-400"
                    : "bg-white/35"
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
          <div className="flex items-center justify-between text-[10px] text-white/45 font-mono">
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

  const handleGoogleSignIn = useCallback(async () => {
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
      const result = (await signIn("google", {
        callbackUrl: window.location.href,
      })) as { error?: string } | undefined;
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
    const onTriggerLogin = () => {
      void handleGoogleSignIn();
    };
    window.addEventListener("trigger-google-oauth", onTriggerLogin);
    return () => {
      window.removeEventListener("trigger-google-oauth", onTriggerLogin);
    };
  }, [handleGoogleSignIn]);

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

  const renderYtSyncStatusCard = () => (
    <div
      data-testid="live-sync-badge"
      className={`px-3 py-2 rounded-xl bg-white/[0.05] border flex items-center justify-between gap-2 text-xs ${
        hasActiveCloudSync
          ? "border-emerald-400/25"
          : "border-amber-400/25"
      }`}
    >
      <button
        type="button"
        onClick={() => {
          if (hasActiveCloudSync) {
            setMenuOpen(false);
            if (onSyncLiveNow) {
              onSyncLiveNow();
            } else {
              void refreshSync();
            }
          } else {
            void handleGoogleSignIn();
          }
        }}
        className="flex items-center gap-2 min-w-0 flex-1 text-left text-white/90 hover:text-white cursor-pointer"
      >
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span
            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
              hasActiveCloudSync ? "bg-emerald-400" : "bg-amber-400"
            }`}
          />
          <span
            className={`relative inline-flex rounded-full h-2 w-2 ${
              hasActiveCloudSync
                ? "bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.95)]"
                : "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)]"
            }`}
          />
        </span>
        <span className="font-medium truncate">
          {hasActiveCloudSync ? "Live Sync Active" : "Connect YT Sync"}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          if (onSyncLiveNow) {
            onSyncLiveNow();
          } else if (hasActiveCloudSync) {
            void refreshSync();
          }
        }}
        disabled={syncBusy}
        title={
          hasActiveCloudSync
            ? "Refresh synced library & live history"
            : "Refresh local live sync"
        }
        aria-label="Refresh live sync now"
        className="w-7 h-7 flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/20 text-white/80 hover:text-white transition-colors cursor-pointer disabled:opacity-60 shrink-0"
      >
        <RefreshCw className={`w-3.5 h-3.5 ${syncBusy ? "animate-spin" : ""}`} />
      </button>
    </div>
  );

  return (
    <div className="relative">
      {authNotice && (
        <div
          role="alert"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-[65] max-w-[min(calc(100vw-2rem),28rem)] liquid-glass-elevated border border-rose-400/35 px-3.5 py-2 rounded-full flex items-center gap-2 text-xs text-rose-100 shadow-2xl tab-fade-in"
        >
          <span className="truncate">{authNotice}</span>
          <button
            type="button"
            onClick={() => setAuthNotice(null)}
            aria-label="Dismiss sign-in notice"
            className="p-0.5 rounded-full hover:bg-white/15 text-white/75 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {authLoading ? (
        <div className="liquid-glass-pill px-3 sm:px-3.5 py-2 rounded-full text-xs text-white/60">
          <span className="hidden sm:inline">Checking account…</span>
          <span className="sm:hidden">…</span>
        </div>
      ) : userProfile ? (
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="liquid-glass-pill specular-shine pl-1.5 pr-3.5 py-1.5 rounded-full flex items-center gap-2 text-xs font-medium text-white transition-transform duration-150 hover:scale-[1.03] active:scale-[0.95] cursor-pointer"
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
            <span className="hidden sm:inline max-w-[120px] truncate">
              {userProfile.name || userProfile.email}
            </span>
            <span
              title={syncBusy ? "Syncing YouTube Library" : "Synced"}
              className={`w-2 h-2 rounded-full shrink-0 ${
                syncBusy
                  ? "bg-amber-400 animate-pulse"
                  : isAuthenticated
                    ? "bg-emerald-400"
                    : "bg-white/40"
              }`}
            />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className="fixed right-3 top-14 sm:absolute sm:right-0 sm:top-12 z-40 w-[min(calc(100vw-1.5rem),18.5rem)] max-h-[min(78dvh,480px)] overflow-y-auto glass-scroll liquid-glass-menu rounded-2xl p-2 shadow-2xl space-y-1.5 tab-fade-in"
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
                      <User className="w-4 h-4 text-white/80" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-white truncate">
                      {userProfile.name || "Google Account"}
                    </div>
                    {userProfile.email && (
                      <div className="text-[11px] text-white/55 truncate">
                        {userProfile.email}
                      </div>
                    )}
                  </div>
                </div>

                {renderYtSyncStatusCard()}

                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    if (onSyncLiveNow) {
                      onSyncLiveNow();
                    } else {
                      void refreshSync();
                    }
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-white/90 hover:bg-white/12 transition-colors cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${syncBusy ? "animate-spin" : ""}`}
                  />
                  <span>Sync YouTube Library</span>
                </button>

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
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs text-rose-300 hover:bg-white/12 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>

                <div className="px-3 pt-1.5 pb-0.5 border-t border-white/10 flex items-center justify-between text-[10px] text-white/45">
                  <Link
                    href="/privacy"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-white/80 transition-colors"
                  >
                    Privacy Policy
                  </Link>
                  <Link
                    href="/terms"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-white/80 transition-colors"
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
            className="liquid-glass-pill specular-shine px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full flex items-center gap-1.5 sm:gap-2 text-xs font-semibold text-white whitespace-nowrap transition-transform duration-150 hover:scale-[1.04] active:scale-[0.94] cursor-pointer"
          >
            {signingIn ? (
              <Loader2 className="w-3.5 h-3.5 text-rose-400 animate-spin shrink-0" />
            ) : (
              <Sparkles className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            )}
            <span className="md:hidden">
              {signingIn ? "Signing in…" : "Sign in"}
            </span>
            <span className="hidden md:inline">
              {signingIn ? "Redirecting to Google…" : "Sign in with Google"}
            </span>
            <span
              className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
              aria-hidden="true"
            />
          </button>

          {menuOpen && (
            <>
              <div
                className="fixed inset-0 z-30"
                onClick={() => setMenuOpen(false)}
              />
              <div
                onClick={(e) => e.stopPropagation()}
                className="fixed right-3 top-14 sm:absolute sm:right-0 sm:top-12 z-40 w-[min(calc(100vw-1.5rem),18.5rem)] max-h-[min(78dvh,480px)] overflow-y-auto glass-scroll liquid-glass-menu rounded-2xl p-2.5 shadow-2xl space-y-2 tab-fade-in"
              >
                <button
                  type="button"
                  onClick={() => void handleGoogleSignIn()}
                  disabled={signingIn}
                  className="w-full liquid-glass-pill specular-shine px-3.5 py-2.5 rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer disabled:opacity-70"
                >
                  {signingIn ? (
                    <Loader2 className="w-3.5 h-3.5 text-rose-400 animate-spin shrink-0" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  )}
                  <span>
                    {signingIn ? "Redirecting to Google…" : "Sign in with Google"}
                  </span>
                </button>

                {renderYtSyncStatusCard()}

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

                <div className="px-3 pt-1.5 pb-0.5 border-t border-white/10 flex items-center justify-between text-[10px] text-white/45">
                  <Link
                    href="/privacy"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-white/80 transition-colors"
                  >
                    Privacy Policy
                  </Link>
                  <Link
                    href="/terms"
                    onClick={() => setMenuOpen(false)}
                    className="hover:text-white/80 transition-colors"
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
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto glass-scroll liquid-glass-menu rounded-3xl p-5 sm:p-6 shadow-2xl border border-white/15 space-y-4 text-white"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-2xl bg-rose-500/20 border border-rose-400/30 flex items-center justify-center">
                  <KeyRound className="w-4.5 h-4.5 text-rose-300" />
                </span>
                <div>
                  <h3 className="text-base font-bold">
                    Google OAuth Not Configured
                  </h3>
                  <p className="text-xs text-white/60">
                    Add your Google Cloud OAuth credentials to enable login
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSetupModalOpen(false)}
                aria-label="Close setup instructions"
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/75 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2 text-xs text-white/80 leading-relaxed">
              <p>
                1. Enable the <strong>YouTube Data API v3</strong> in Google
                Cloud Console and create a Web Application OAuth client with scope{" "}
                <code className="px-1 py-0.5 rounded bg-black/40 text-rose-200">
                  youtube.readonly
                </code>
                .
              </p>
              <p>2. Add this Authorized Redirect URI:</p>
              <div className="flex items-center gap-2 rounded-xl bg-black/45 border border-white/10 px-2.5 py-2">
                <code className="text-[11px] text-sky-300 truncate flex-1">
                  {redirectUri}
                </code>
                <button
                  type="button"
                  onClick={copyRedirectUri}
                  className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  {copiedRedirect ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-400" />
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
                <code className="px-1 py-0.5 rounded bg-black/40 text-white">
                  GOOGLE_CLIENT_ID
                </code>
                ,{" "}
                <code className="px-1 py-0.5 rounded bg-black/40 text-white">
                  GOOGLE_CLIENT_SECRET
                </code>
                ,{" "}
                <code className="px-1 py-0.5 rounded bg-black/40 text-white">
                  NEXTAUTH_SECRET
                </code>
                , and{" "}
                <code className="px-1 py-0.5 rounded bg-black/40 text-white">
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
