"use client";

import { REVEAL_CURVE } from "@/lib/motion";
import { usePresence, useReducedMotion } from "framer-motion";
import { useEffectEvent, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from "react";

type Props = { children: ReactNode; collapse: () => void };

export function PlayerSheet({ children, collapse }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [present, remove] = usePresence();
  // Playback ticks can replace the presence callback while the sheet is exiting.
  // Read the latest callback without restarting the animation on every tick.
  const finishExit = useEffectEvent(() => remove?.());
  const reduced = useReducedMotion();
  const interrupted = useRef(new Map<HTMLElement, Keyframe>());
  const pull = useRef<{ id: number; start: number; time: number } | null>(null);

  useLayoutEffect(() => {
    const sheet = root.current!;
    const previous = document.activeElement;
    sheet.querySelector<HTMLButtonElement>("[aria-label=Collapse]")?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const sheet = root.current!;
    const dock = Array.from(document.querySelectorAll<HTMLElement>(".player-glass"))
      .find(el => el.offsetWidth > 0);
    const artwork = sheet.querySelector<HTMLElement>(".np-art")!;
    const tile = dock?.querySelector<HTMLElement>("[data-mini-art]");
    const animations: Animation[] = [];
    const elements = new Map<HTMLElement, string[]>();
    const duration = reduced ? 120 : present ? 510 : 390;
    function run(node: HTMLElement, from: Keyframe, to: Keyframe, time = duration, delay = 0) {
      elements.set(node, Object.keys(from));
      const start = interrupted.current.get(node) ?? (present ? from : to);
      animations.push(node.animate([start, present ? to : from], {
        duration: time, delay, fill: "both",
        easing: present ? REVEAL_CURVE : "cubic-bezier(.4,0,.2,1)",
      }));
    }

    // Read the two live layouts on each trip, including after a device rotation.
    const offset = Number.parseFloat(sheet.style.translate.split(" ")[1]) || 0;
    sheet.style.translate = "";
    if (reduced || !dock || !tile) {
      run(sheet, { opacity: 0 }, { opacity: 1 }, 120);
    } else {
      const small = tile.getBoundingClientRect();
      const large = artwork.getBoundingClientRect();
      const face = artwork.querySelector(".np-face")!.getBoundingClientRect();
      const bar = dock.getBoundingClientRect();
      const viewport = sheet.getBoundingClientRect();
      const dx = small.left + small.width / 2 - large.left - large.width / 2;
      const dy = small.top + small.height / 2 - large.top - large.height / 2;
      const scale = small.width / Math.max(1, face.width);
      const inset = [bar.top, viewport.right - bar.right, viewport.bottom - bar.bottom, bar.left];
      run(sheet, { clipPath: "inset(" + inset.join("px ") + "px round 36px)" },
        { clipPath: "inset(0px 0px 0px 0px round 0px)" });
      run(artwork, { transform: `translate3d(${dx}px,${dy}px,0) scale(${scale})` },
        { transform: "translate3d(0,0,0) scale(1)" });
      for (const child of sheet.querySelectorAll<HTMLElement>("[data-reveal]")) {
        run(child, { opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "translateY(0)" },
          present ? 330 : 150, present ? 115 : 0);
      }
      run(dock, { opacity: 1 }, { opacity: 0 }, 105, present ? 0 : duration - 105);
    }
    if (offset) {
      animations.push(sheet.animate([{ translate: "0 " + offset + "px" }, { translate: "0 0" }],
        { duration, easing: "ease-out" }));
    }
    const snapshot = interrupted.current;
    snapshot.clear();
    let current = true;
    Promise.all(animations.map(animation => animation.finished)).then(() => {
      if (!current) return;
      if (!present) finishExit();
      else animations.forEach(animation => animation.cancel());
    }, () => { /* Replaced by a new transition. */ });
    return () => {
      current = false;
      // A fast second gesture should continue from the visible frame.
      if (animations.some(animation => animation.playState === "running")) {
        for (const [element, keys] of elements) {
          const style = getComputedStyle(element);
          snapshot.set(element, Object.fromEntries(keys.map(key => [
            key, key === "clipPath" ? style.clipPath : style.getPropertyValue(key),
          ])));
        }
      }
      animations.forEach(animation => animation.cancel());
    };
  }, [present, reduced]);

  function release(e: PointerEvent<HTMLDivElement>) {
    const drag = pull.current;
    if (!drag || drag.id !== e.pointerId) return;
    pull.current = null;
    const sheet = e.currentTarget;
    const distance = e.clientY - drag.start;
    const speed = distance / Math.max(1, e.timeStamp - drag.time);
    if (e.type === "pointerup" && (distance > Math.min(115, sheet.clientHeight * .16) ||
        (distance > 34 && speed > .65))) {
      collapse();
    } else {
      const translate = sheet.style.translate;
      sheet.style.translate = "";
      if (translate) sheet.animate([{ translate }, { translate: "0 0" }], {
        duration: 270, easing: "cubic-bezier(.2,.8,.25,1)",
      });
    }
  }

  return (
    <div ref={root} className="now-playing-view fixed inset-0 z-50 overflow-hidden"
      role="dialog" aria-modal="true" aria-label="Now Playing"
      onPointerDown={e => {
        if (!present || !e.isPrimary || e.button !== 0 || !(e.target as Element).closest("[data-pull]")) return;
        pull.current = { id: e.pointerId, start: e.clientY, time: e.timeStamp };
      }}
      onPointerMove={e => {
        const drag = pull.current;
        if (!drag || drag.id !== e.pointerId || !present) return;
        const dy = Math.max(0, e.clientY - drag.start);
        if (dy > 5 && !e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId);
        if (!reduced) e.currentTarget.style.translate = "0 " + dy * .72 + "px";
      }}
      onPointerUp={release} onPointerCancel={release}
    >
      {children}
    </div>
  );
}
