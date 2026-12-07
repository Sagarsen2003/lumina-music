"use client";

import React from "react";
import { SessionProvider } from "next-auth/react";
import { LibraryProvider } from "@/context/LibraryContext";
import { OfflineProvider } from "@/context/OfflineContext";
import { AudioProvider } from "@/context/AudioContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <LibraryProvider>
        <OfflineProvider>
          <AudioProvider>{children}</AudioProvider>
        </OfflineProvider>
      </LibraryProvider>
    </SessionProvider>
  );
}
