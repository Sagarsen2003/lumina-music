"use client";

import { useLayoutEffect, useRef } from "react";

// Moving an iframe between DOM parents reloads it. Position the same player
// over a reserved space as the layout changes or Now Playing expands.
export function YouTubeDock({ visible, expanded, pane }: {
  visible: boolean;
  expanded: boolean;
  pane: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const dock = ref.current;
    if (!dock || !visible) return;
    const rail = document.querySelector<HTMLElement>(".video-rail");
    const strip = document.querySelector<HTMLElement>(".video-strip");
    const artwork = expanded ? document.querySelector<HTMLElement>(".np-art-slot") : null;
    const position = () => {
      const slot = artwork ?? (rail?.offsetWidth ? rail : strip);
      if (!slot) return;
      // Use layout coordinates so animation transforms never shrink the video.
      let x = 0, y = 0;
      let node: HTMLElement | null = slot;
      while (node) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent as HTMLElement | null;
      }
      const width = Math.max(200, Math.min(slot.offsetWidth, slot.offsetHeight * 16 / 9));
      const height = Math.max(200, Math.min(slot.offsetHeight, width * 9 / 16));
      Object.assign(dock.style, {
        left: x + (slot.offsetWidth - width) / 2 + "px",
        top: y + (slot.offsetHeight - height) / 2 + "px",
        width: width + "px", height: height + "px",
      });
    };
    const observer = new ResizeObserver(position);
    for (const node of [rail, strip, artwork]) if (node) observer.observe(node);
    position();
    window.addEventListener("resize", position);
    return () => {
      window.removeEventListener("resize", position);
      observer.disconnect();
    };
  }, [visible, expanded, pane]);
  return <div ref={ref} id="youtube-dock" hidden={!visible} data-expanded={expanded} />;
}
