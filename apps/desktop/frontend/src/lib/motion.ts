import { useSyncExternalStore } from "react";
import { SaveMotionLevel } from "../../wailsjs/go/main/App";
import { DEFAULT_MOTION_LEVEL, MOTION_LEVELS, type MotionLevel } from "@/store/defaults";
import { subscribeRootAttrs } from "./rootAttrs";

export type { MotionLevel };

/** Native macOS-like curve: crisp launch, gentle settle. */
export const MOTION_EASE = [0.2, 0.8, 0.2, 1] as const;

/** Snappy spring for gliding menu pills, tab underlines, and active indicators. */
export const MOTION_SPRING_PILL = {
  type: "spring" as const,
  stiffness: 520,
  damping: 38,
};

/** Fast panel/overlay fade-lift durations (in seconds). */
export const MOTION_DURATION_FAST = 0.14;
export const MOTION_DURATION_NORMAL = 0.2;

/**
 * Content folding open and shut in place: height and opacity, so what is
 * below moves with it. Put on a wrapper that clips while it moves (see Reveal).
 */
export const MOTION_FOLD = {
  initial: { height: 0, opacity: 0 },
  animate: { height: "auto", opacity: 1 },
  exit: { height: 0, opacity: 0 },
} as const;

/** Something arriving or leaving where it can't be clipped. */
export const MOTION_FADE = {
  initial: { opacity: 0 },
  animate: { opacity: 1 },
  exit: { opacity: 0 },
} as const;

/**
 * A transition on the app's curve that follows the Motion setting: full
 * moves for `seconds`, reduced and off land at once. Read when the change
 * starts, so callers needn't subscribe to the setting.
 */
export function motionTransition(seconds: number = MOTION_DURATION_NORMAL, level: MotionLevel = readMotionLevel()) {
  return level === "full" && seconds > 0 ? { duration: seconds, ease: MOTION_EASE } : { duration: 0 };
}

export function normalizeMotionLevel(value: unknown): MotionLevel {
  return MOTION_LEVELS.includes(value as MotionLevel) ? (value as MotionLevel) : DEFAULT_MOTION_LEVEL;
}

/** Motion lives on <html data-motion>: CSS gates on it and every window reads it from there. */
export function applyMotionLevel(level: unknown) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.motion = normalizeMotionLevel(level);
}

export function readMotionLevel(): MotionLevel {
  if (typeof document === "undefined") return DEFAULT_MOTION_LEVEL;
  return normalizeMotionLevel(document.documentElement.dataset.motion);
}

/** Current motion level; re-renders only when it changes. */
export function useMotionLevel(): MotionLevel {
  return useSyncExternalStore(subscribeRootAttrs, readMotionLevel, readMotionLevel);
}

/** Speed multiplier and freeze flag for canvas/SVG animations. */
export function motionPlayback(level: MotionLevel): { speed: number; frozen: boolean } {
  return { speed: level === "reduced" ? 0.5 : 1, frozen: level === "off" };
}

/** Apply at once, then persist; main broadcasts it to the other windows. */
export async function saveMotionLevel(level: MotionLevel) {
  applyMotionLevel(level);
  await SaveMotionLevel(level);
}
