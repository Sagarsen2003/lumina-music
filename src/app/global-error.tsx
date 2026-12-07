"use client";

import React from "react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-dvh w-full bg-[#030712] text-white flex items-center justify-center p-6 antialiased">
        <div className="rounded-3xl border border-white/20 bg-white/[0.06] max-w-md w-full p-7 text-center space-y-4 backdrop-blur-xl">
          <h2 className="text-xl font-bold tracking-tight">
            Lumina Music recovered from an error
          </h2>
          <p className="text-sm text-white/65">
            Reload the view to continue listening.
          </p>
          <button
            type="button"
            onClick={reset}
            className="px-5 py-2.5 rounded-full bg-white text-black text-xs font-semibold cursor-pointer hover:bg-white/90 transition-colors"
          >
            Reload View
          </button>
        </div>
      </body>
    </html>
  );
}
