"use client";

import { isNativeTrack } from "@/lib/collection";
import React from "react";
import type { ArtistRef, Track } from "@/types/music";
import { prefetchCollection } from "@/lib/collection-cache";
import { useArtistNavigation } from "@/context/NavigationContext";

interface ArtistLinksProps {
  track?: Track;
  artistName?: string;
  artistId?: string | null;
  thumbnail?: string;
  className?: string;
  onAfterNavigate?: () => void;
}

const SKIP_ARTIST_LABELS = new Set([
  "various artists",
  "unknown artist",
  "artist",
]);

function resolveTargetId(name: string, id?: string | null): string {
  const cleanId = id?.trim() || "";
  if (cleanId && cleanId.startsWith("UC")) return cleanId;
  return cleanId || `lookup:${name}`;
}

/**
 * Renders interactive artist links anywhere on the page (track rows, cards,
 * spotlight, albums, queue). Clicking any artist opens the Artist view directly
 * with individual links for each artist.
 */
export function ArtistLinks({
  track,
  artistName,
  artistId,
  thumbnail,
  className = "",
  onAfterNavigate,
}: ArtistLinksProps) {
  const { openArtistByName } = useArtistNavigation();

  if (track && isNativeTrack(track.videoId)) return <span className={className}>{track.artist}</span>;
  const thumb = thumbnail || track?.thumbnail || "";

  // Build normalized clickable artist entries
  const refs: ArtistRef[] = (() => {
    if (track?.artists && track.artists.length > 0) {
      return track.artists.filter((a) => Boolean(a?.name?.trim()));
    }
    const raw = (artistName ?? track?.artist ?? "").trim();
    if (!raw) return [];
    // Keep composite display names unless comma-separated collaborators are distinct
    const parts = raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      return parts.map((name, idx) => ({
        name,
        id: idx === 0 ? artistId ?? null : null,
      }));
    }
    return [{ name: raw, id: artistId ?? null }];
  })();

  if (refs.length === 0) return null;

  return (
    <span
      className={`inline-block max-w-full truncate align-bottom ${className}`}
    >
      {refs.map((ref, idx) => {
        const cleanName = ref.name.trim();
        const lower = cleanName.toLowerCase();
        const isGeneric = SKIP_ARTIST_LABELS.has(lower);
        const prefId = resolveTargetId(cleanName, ref.id);

        return (
          <React.Fragment key={`${cleanName}-${idx}`}>
            {idx > 0 && <span className="mr-1">,</span>}
            {isGeneric ? (
              <span>{cleanName}</span>
            ) : (
              <button
                type="button"
                onPointerEnter={() => prefetchCollection("artist", prefId)}
                onClick={(e) => {
                  e.stopPropagation();
                  openArtistByName(cleanName, thumb, ref.id);
                  onAfterNavigate?.();
                }}
                title={`Go to artist: ${cleanName}`}
                className="text-left hover:text-ink hover:underline transition-colors cursor-pointer"
              >
                {cleanName}
              </button>
            )}
          </React.Fragment>
        );
      })}
    </span>
  );
}
