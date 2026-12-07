"use client";

import React, { createContext, useContext } from "react";
import type { ArtistSummary, Track } from "@/types/music";

interface ArtistNavigationContextValue {
  openArtist: (artist: ArtistSummary) => void;
  openArtistByName: (
    name: string,
    thumbnail?: string,
    explicitId?: string | null
  ) => void;
  openArtistFromTrack: (track: Track) => void;
}

const noop = () => {};

const ArtistNavigationContext = createContext<ArtistNavigationContextValue>({
  openArtist: noop,
  openArtistByName: noop,
  openArtistFromTrack: noop,
});

export function ArtistNavigationProvider({
  value,
  children,
}: {
  value: ArtistNavigationContextValue;
  children: React.ReactNode;
}) {
  return (
    <ArtistNavigationContext.Provider value={value}>
      {children}
    </ArtistNavigationContext.Provider>
  );
}

export function useArtistNavigation(): ArtistNavigationContextValue {
  return useContext(ArtistNavigationContext);
}
