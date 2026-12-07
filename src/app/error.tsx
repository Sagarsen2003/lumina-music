"use client";

import React, { useEffect } from "react";
import { RotateCcw, Sparkles } from "lucide-react";

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Lumina ErrorBoundary]", error);
  }, [error]);

  return (
    <div className="min-h-dvh w-full bg-[#030712] text-white flex items-center justify-center p-6">
      <div className="liquid-glass-elevated specular-shine rounded-[28px] max-w-md w-full p-7 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/35 flex items-center justify-center mx-auto">
          <Sparkles className="w-6 h-6 text-rose-300" />
        </div>
        <h2 className="text-xl font-bold tracking-tight">
          Something hit a snag
        </h2>
        <p className="text-xs sm:text-sm text-white/65 leading-relaxed">
          An unexpected interface error occurred. Your library and queue remain
          safe.
        </p>
        <button
          type="button"
          onClick={reset}
          className="liquid-glass-pill px-5 py-2.5 rounded-full inline-flex items-center gap-2 text-xs font-semibold text-white hover:bg-white/15 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Try Again</span>
        </button>
      </div>
    </div>
  );
}
