"use client";

import { MotionConfig } from "framer-motion";
import React from "react";
import { SessionProvider } from "next-auth/react";
import { MusicSyncProvider } from "./MusicSync";
import { LibraryProvider } from "@/context/LibraryContext";
import { OfflineProvider } from "@/context/OfflineContext";
import { AudioProvider } from "@/context/AudioContext";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <LibraryProvider>
        <OfflineProvider>
          <MotionConfig reducedMotion="user">
            <AudioProvider>
              <MusicSyncProvider>{children}</MusicSyncProvider>
            </AudioProvider>
          </MotionConfig>
        </OfflineProvider>
      </LibraryProvider>
    </SessionProvider>
  );
}
