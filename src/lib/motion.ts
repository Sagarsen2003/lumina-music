import type { Transition } from "framer-motion";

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
