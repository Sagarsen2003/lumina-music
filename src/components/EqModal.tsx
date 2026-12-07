"use client";

import React, { useEffect } from "react";
import { Activity, Infinity as InfinityIcon, RotateCcw, Sliders, X } from "lucide-react";
import { useAudio } from "@/context/AudioContext";
import { EQ_LABELS, EQ_PRESETS } from "@/lib/audio-eq";

export function EqModal() {
  const {
    isEqOpen,
    setEqOpen,
    activeEngine,
    eqBands,
    eqPreset,
    setEqBand,
    applyEqPreset,
    normalizationEnabled,
    toggleNormalization,
    isAutoplayEnabled,
    toggleAutoplay,
    palette,
  } = useAudio();

  useEffect(() => {
    if (!isEqOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.stopImmediatePropagation();
        setEqOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isEqOpen, setEqOpen]);

  if (!isEqOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Audio Engine and 10-Band EQ"
      onClick={() => setEqOpen(false)}
      className="fixed inset-0 z-[65] bg-black/55 backdrop-blur-md flex items-center justify-center p-4 tab-fade-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="liquid-glass-elevated specular-shine rounded-[32px] w-full max-w-2xl max-h-[90dvh] overflow-y-auto glass-scroll p-4 sm:p-6 space-y-5 sm:space-y-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-2xl flex items-center justify-center border border-white/25"
              style={{
                background: `linear-gradient(135deg, ${palette.vibrant}, ${palette.accent})`,
              }}
            >
              <Sliders className="w-4.5 h-4.5 text-white" />
            </span>
            <div>
              <h2 className="text-lg font-bold text-white leading-tight">
                Audio Engine &amp; 10-Band EQ
              </h2>
              <p className="text-xs text-white/55">
                Real-time Web Audio DSP, Sound Check normalization &amp; autoplay
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEqOpen(false)}
            aria-label="Close Equalizer"
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {activeEngine === "youtube" && (
          <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-100/90">
            Playing via YouTube Embed fallback — 10-band EQ and Sound Check apply automatically when using cached offline songs, local server, or <code className="text-white/95">STREAM_BACKEND_URL</code>.
          </div>
        )}

            {/* DSP Switches */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={toggleNormalization}
                className={`liquid-glass-subtle rounded-2xl p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                  normalizationEnabled ? "border-white/35 bg-white/[0.12]" : ""
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Activity className="w-4 h-4 text-emerald-300 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Loudness Normalization
                    </div>
                    <div className="text-[11px] text-white/50">
                      DynamicsCompressorNode (Sound Check)
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                    normalizationEnabled
                      ? "bg-emerald-400/25 text-emerald-200 border border-emerald-300/40"
                      : "bg-white/10 text-white/50"
                  }`}
                >
                  {normalizationEnabled ? "On" : "Off"}
                </span>
              </button>

              <button
                onClick={toggleAutoplay}
                className={`liquid-glass-subtle rounded-2xl p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                  isAutoplayEnabled ? "border-white/35 bg-white/[0.12]" : ""
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <InfinityIcon className="w-4 h-4 text-sky-300 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Infinite Smart Autoplay
                    </div>
                    <div className="text-[11px] text-white/50">
                      Queues related tracks when list ends
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                    isAutoplayEnabled
                      ? "bg-sky-400/25 text-sky-200 border border-sky-300/40"
                      : "bg-white/10 text-white/50"
                  }`}
                >
                  {isAutoplayEnabled ? "On" : "Off"}
                </span>
              </button>
            </div>

            {/* Presets */}
            <div className="flex flex-wrap items-center gap-2">
              {EQ_PRESETS.map((preset) => {
                const active = eqPreset === preset.id;
                return (
                  <button
                    type="button"
                    key={preset.id}
                    onClick={() => applyEqPreset(preset.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-[transform,colors] duration-150 hover:scale-[1.04] active:scale-[0.94] cursor-pointer ${
                      active
                        ? "bg-white text-black font-semibold shadow-md"
                        : "liquid-glass-pill text-white/80 hover:text-white"
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}

              <button
                onClick={() => applyEqPreset("flat")}
                title="Reset EQ to Flat"
                className="ml-auto px-3 py-1.5 rounded-full text-xs text-white/65 hover:text-white hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* 10-Band Vertical Sliders */}
            <div className="liquid-glass rounded-[24px] px-3 sm:px-5 py-5 overflow-x-auto glass-scroll">
              <div className="grid grid-cols-10 gap-2 sm:gap-3 items-end min-w-[460px] sm:min-w-0">
                {EQ_LABELS.map((label, idx) => {
                  const db = eqBands[idx] ?? 0;
                  return (
                    <div
                      key={label}
                      className="flex flex-col items-center gap-2"
                    >
                      <span className="text-[10px] font-mono tabular-nums text-white/70">
                        {db > 0 ? `+${db}` : db}
                      </span>

                      <div className="h-32 w-full flex items-center justify-center relative">
                        <input
                          type="range"
                          min={-12}
                          max={12}
                          step={1}
                          value={db}
                          onChange={(e) => setEqBand(idx, Number(e.target.value))}
                          aria-label={`${label} Hz EQ band`}
                          className="glass-range touch-none w-28 -rotate-90 origin-center accent-white"
                        />
                      </div>

                      <span className="text-[10px] font-semibold text-white/55">
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
  );
}
