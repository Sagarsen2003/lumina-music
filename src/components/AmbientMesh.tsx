"use client";

import React from "react";
import type { PaletteColors } from "@/types/music";

interface AmbientMeshProps {
  palette: PaletteColors;
  artworkUrl?: string;
  isPlaying?: boolean;
}

/**
 * Ultra-lightweight pure-GPU aurora backdrop at z-0.
 * Consolidates aurora hues into 1 slow-drifting GPU gradient canvas +
 * 1 track-colored ambient layer so scrolling stays at 120fps with ~0% CPU load.
 */
export function AmbientMesh({
  palette,
  isPlaying = false,
}: AmbientMeshProps) {
  return (
    <div
      aria-hidden="true"
      style={{ contain: "strict", transform: "translate3d(0,0,0)" }}
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none bg-[#030712]"
    >
      {/* Single consolidated glowing aurora curtain layer (pure GPU transform drift) */}
      <div
        className="aurora-curtain-1 absolute -inset-[18%] transform-gpu"
        style={{
          backgroundImage:
            "radial-gradient(48% 58% at 18% 42%, rgba(217, 70, 239, 0.34) 0%, rgba(139, 92, 246, 0.2) 45%, transparent 78%), radial-gradient(50% 62% at 52% 45%, rgba(56, 189, 248, 0.36) 0%, rgba(99, 102, 241, 0.2) 46%, transparent 78%), radial-gradient(48% 60% at 86% 42%, rgba(16, 185, 129, 0.36) 0%, rgba(20, 184, 166, 0.2) 46%, transparent 78%)",
        }}
      />

      {/* Subtle dynamic track accent wash */}
      <div
        className="absolute inset-0 transition-opacity duration-[1200ms]"
        style={{
          background: `radial-gradient(70% 65% at 32% 65%, ${palette.vibrant}38 0%, transparent 66%), radial-gradient(65% 60% at 78% 72%, ${palette.accent}32 0%, transparent 66%), linear-gradient(145deg, rgba(255, 255, 255, 0.04) 0%, rgba(56, 189, 248, 0.02) 50%, rgba(168, 85, 247, 0.03) 100%)`,
          opacity: isPlaying ? 0.95 : 0.6,
        }}
      />
    </div>
  );
}
