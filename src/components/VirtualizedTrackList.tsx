"use client";
"use no memo";

import React, { useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { Track } from "@/types/music";
import { TrackRow } from "@/components/TrackRow";

interface VirtualizedTrackListProps {
  tracks: Track[];
  onStartRadio?: (track: Track) => void;
  renderRightSlot?: (track: Track, index: number) => React.ReactNode;
  virtualThreshold?: number;
}

/**
 * Uses @tanstack/react-virtual for playlists over 50 tracks to keep scrolling locked at 120fps.
 */
export function VirtualizedTrackList({
  tracks,
  onStartRadio,
  renderRightSlot,
  virtualThreshold = 50,
}: VirtualizedTrackListProps) {
  const parentRef = useRef<HTMLDivElement>(null);
  const shouldVirtualize = tracks.length > virtualThreshold;

  // eslint-disable-next-line react-hooks/incompatible-library -- @tanstack/react-virtual returns non-memoizable helpers; module uses "use no memo"
  const rowVirtualizer = useVirtualizer({
    count: shouldVirtualize ? tracks.length : 0,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 68,
    measureElement: (el) => el.getBoundingClientRect().height,
    overscan: 8,
  });

  if (!shouldVirtualize) {
    return (
      <div className="space-y-0.5">
        {tracks.map((track, idx) => (
          <TrackRow
            key={`${track.videoId}-${idx}`}
            track={track}
            index={idx}
            queueContext={tracks}
            onStartRadio={onStartRadio}
            rightSlot={renderRightSlot ? renderRightSlot(track, idx) : undefined}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      className="max-h-[68vh] overflow-y-auto glass-scroll pr-1"
    >
      <div
        style={{
          height: `${rowVirtualizer.getTotalSize()}px`,
          width: "100%",
          position: "relative",
        }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualRow) => {
          const idx = virtualRow.index;
          const track = tracks[idx];
          if (!track) return null;
          return (
            <div
              key={`${track.videoId}-${idx}`}
              data-index={idx}
              ref={rowVirtualizer.measureElement}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translate3d(0, ${virtualRow.start}px, 0)`,
              }}
            >
              <TrackRow
                track={track}
                index={idx}
                queueContext={tracks}
                onStartRadio={onStartRadio}
                rightSlot={
                  renderRightSlot ? renderRightSlot(track, idx) : undefined
                }
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
