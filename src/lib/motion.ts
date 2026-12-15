import type { Transition } from "framer-motion";

export const REVEAL_EASE = [.21, .83, .24, 1] as const;
export const REVEAL_CURVE = `cubic-bezier(${REVEAL_EASE.join(",")})`;

export const APPLE_SPRING: Transition = {
  type: "spring",
  stiffness: 340,
  damping: 32,
  mass: 0.8,
};

export const APPLE_SPRING_SNAPPY: Transition = {
  type: "spring",
  stiffness: 400,
  damping: 34,
  mass: 0.75,
};

export const APPLE_SPRING_SOFT: Transition = {
  type: "spring",
  stiffness: 260,
  damping: 30,
  mass: 0.85,
};

export const PANEL_MOTION = {
  initial: { opacity: 0, scale: .94 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: .97, transition: { duration: .13 } },
  transition: { ...APPLE_SPRING_SNAPPY, opacity: { duration: .16 } },
};
