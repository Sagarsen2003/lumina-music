"use client";

import { AnimatePresence, motion } from "framer-motion";
import React, { useEffect } from "react";
import { Activity, Infinity as InfinityIcon, RotateCcw, Sliders, X } from "lucide-react";
import { TransitionControls } from "@/components/TransitionControls";
import { useAudio } from "@/context/AudioContext";
import { APPLE_SPRING } from "@/lib/motion";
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

  return (
    <AnimatePresence>
      {isEqOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: .2 }}
          role="dialog"
          aria-modal="true"
          aria-label="Audio Engine and 10-Band EQ"
          onClick={() => setEqOpen(false)}
          className="fixed inset-0 z-[65] bg-black/35 flex items-center justify-center p-4"
        >
          <motion.div
            initial={{ y: 24, scale: .96 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 16, scale: .98 }}
            transition={APPLE_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="eq-panel liquid-glass-elevated specular-shine rounded-[32px] w-full max-w-2xl max-h-[90dvh] overflow-y-auto glass-scroll p-4 sm:p-6 space-y-5 sm:space-y-6"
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
                  <Sliders className="w-4.5 h-4.5 text-ink" />
                </span>
                <div>
                  <h2 className="text-lg font-bold text-ink leading-tight">
                    Equalizer
                  </h2>
                  <p className="text-xs text-muted">
                    {activeEngine === "youtube" ? "EQ applies to Lumina Originals and imports" : "10 bands & playback preferences"}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setEqOpen(false)}
                aria-label="Close Equalizer"
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-ink transition-transform duration-150 hover:scale-105 active:scale-90 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* DSP Switches */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={toggleNormalization}
                className={`liquid-glass-subtle rounded-2xl p-3.5 flex items-center justify-between text-left transition-colors cursor-pointer ${
                  normalizationEnabled ? "border-white/35 bg-white/[0.12]" : ""
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Activity className="w-4 h-4 text-emerald-800 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-ink">
                      Loudness Normalization
                    </div>
                    <div className="text-[11px] text-muted">
                      Sound Check
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                    normalizationEnabled
                      ? "bg-emerald-400/25 text-emerald-800 border border-emerald-300/40"
                      : "bg-white/10 text-muted"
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
                  <InfinityIcon className="w-4 h-4 text-sky-800 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-ink">
                      Infinite Smart Autoplay
                    </div>
                    <div className="text-[11px] text-muted">
                      Queues related tracks when list ends
                    </div>
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                    isAutoplayEnabled
                      ? "bg-sky-400/25 text-sky-800 border border-sky-300/40"
                      : "bg-white/10 text-muted"
                  }`}
                >
                  {isAutoplayEnabled ? "On" : "Off"}
                </span>
              </button>
            </div>

            <div className="liquid-glass-subtle rounded-2xl p-3.5">
              <TransitionControls />
            </div>

            {/* Presets */}
            <div className="flex flex-wrap items-center gap-2">
              {EQ_PRESETS.map((preset) => {
                const active = eqPreset === preset.id;
                return (
                  <button
                    type="button"
                    key={preset.id}
                    aria-pressed={active}
                    onClick={() => applyEqPreset(preset.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-medium transition-[transform,colors] duration-150 hover:scale-[1.04] active:scale-[0.94] cursor-pointer ${
                      active
                        ? "bg-white text-black font-semibold shadow-md"
                        : "liquid-glass-pill text-ink"
                    }`}
                  >
                    {preset.name}
                  </button>
                );
              })}

              <button
                onClick={() => applyEqPreset("flat")}
                title="Reset EQ to Flat"
                className="ml-auto px-3 py-1.5 rounded-full text-xs text-secondary hover:text-ink hover:bg-white/10 inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
            </div>

            {/* 10-Band Vertical Sliders */}
            <div className="liquid-glass rounded-[24px] px-1 sm:px-5 py-5 overflow-x-auto glass-scroll">
              <div className="grid grid-cols-10 gap-0.5 sm:gap-3 items-end">
                {EQ_LABELS.map((label, idx) => {
                  const db = eqBands[idx] ?? 0;
                  return (
                    <div
                      key={label}
                      className="flex min-w-0 flex-col items-center gap-2"
                    >
                      <span className="text-[10px] font-mono tabular-nums text-secondary">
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
                          className="glass-range eq-range touch-none shrink-0 w-28 -rotate-90 origin-center"
                        />
                      </div>

                      <span className="text-[10px] font-semibold text-muted">
                        {label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
