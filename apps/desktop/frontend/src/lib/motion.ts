import { useSyncExternalStore } from "react";
import { SaveMotionLevel } from "../../wailsjs/go/main/App";
import { DEFAULT_MOTION_LEVEL, MOTION_LEVELS, type MotionLevel } from "@/store/defaults";
import { subscribeRootAttrs } from "./rootAttrs";

export type { MotionLevel };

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
