"use client";

import { AudioLines } from "lucide-react";
import { useAudio } from "@/context/AudioContext";

export function TransitionControls() {
  const { activeEngine, crossfadeEnabled, crossfadeSeconds, toggleCrossfade, setCrossfadeSeconds } = useAudio();

  const online = activeEngine === "youtube";
  const modes = online ? ["Continuous", "Fade out & in"] : ["Gapless", "Crossfade"];

  return (
    <section aria-label="Song transitions" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-xs font-semibold text-ink">
          <AudioLines size={15} aria-hidden="true" />
          Song transitions
        </span>
        {crossfadeEnabled && (
          <span className="text-xs tabular-nums text-secondary">{crossfadeSeconds} s</span>
        )}
      </div>
      <div className="flex rounded-xl bg-black/10 p-1" role="group" aria-label="Transition mode">
        {modes.map((mode, index) => {
          const selected = crossfadeEnabled === (index === 1);
          return (
            <button type="button" key={mode} aria-pressed={selected}
              onClick={() => { if (!selected) toggleCrossfade(); }}
              className={`min-h-9 flex-1 rounded-lg text-xs font-semibold transition-colors active:scale-[.98] ${
                selected ? "bg-[var(--ink)] text-[color:var(--page)] shadow-sm" : "text-secondary hover:bg-white/10"
              }`}>
              {mode}
            </button>
          );
        })}
      </div>
      {crossfadeEnabled && (
        <div className="flex items-center gap-3 text-[11px] text-secondary tabular-nums">
          <span>1s</span>
          <div className="relative flex h-8 flex-1 items-center">
            <div className="h-1.5 w-full rounded-full bg-[var(--track)]">
              <div className="h-full rounded-full bg-current"
                style={{ width: `${100 * (crossfadeSeconds - 1) / 11}%` }} />
            </div>
            <input type="range" min={1} max={12} step={1} value={crossfadeSeconds}
              aria-label={online ? "YouTube fade duration in seconds" : "Song crossfade duration in seconds"} aria-valuetext={`${crossfadeSeconds} seconds`}
              onChange={e => setCrossfadeSeconds(Number(e.target.value))}
              className="glass-range absolute inset-0 h-full w-full" />
          </div>
          <span>12s</span>
        </div>
      )}
      <p className="text-[11px] leading-relaxed text-muted">
        {online ? (crossfadeEnabled
          ? "YouTube fades out, then fades in when the next song starts. Device volume controls may limit fading."
          : "Start the next YouTube song as soon as the player is ready. Buffering can cause a brief gap.")
          : (crossfadeEnabled ? "Blend Lumina Originals and imported audio. YouTube uses separate fades."
            : "Play Originals and imports back to back. YouTube starts the next song when ready.")}
      </p>
    </section>
  );
}
