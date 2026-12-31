import { useSyncExternalStore } from "react";
import { SaveMotionLevel } from "../../wailsjs/go/main/App";
import { DEFAULT_MOTION_CHOICE, MOTION_CHOICES, type MotionChoice, type MotionLevel } from "@/store/defaults";
import { subscribeRootAttrs } from "./rootAttrs";

export type { MotionChoice, MotionLevel };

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

const reduceMotion = typeof window === "undefined" ? null : window.matchMedia?.("(prefers-reduced-motion: reduce)");
let choice: MotionChoice = DEFAULT_MOTION_CHOICE;

export function normalizeMotionChoice(value: unknown): MotionChoice {
  return MOTION_CHOICES.includes(value as MotionChoice) ? (value as MotionChoice) : DEFAULT_MOTION_CHOICE;
}

/** What a choice comes to: the Mac's own Reduce Motion decides unless the user did. */
export function resolveMotion(picked: MotionChoice, systemReduces: boolean): MotionLevel {
  if (picked !== "system") return picked;
  return systemReduces ? "reduced" : "full";
}

/** The level lives on <html data-motion>: CSS gates on it and every window reads it from there. */
export function applyMotionChoice(value: unknown) {
  choice = normalizeMotionChoice(value);
  showMotion();
}

function showMotion() {
  if (typeof document === "undefined") return;
  const { dataset } = document.documentElement;
  dataset.motion = resolveMotion(choice, !!reduceMotion?.matches);
  dataset.motionChoice = choice;
}

reduceMotion?.addEventListener("change", showMotion);

export function readMotionLevel(): MotionLevel {
  const level = typeof document === "undefined" ? undefined : document.documentElement.dataset.motion;
  return level === "full" || level === "reduced" || level === "off" ? level : resolveMotion(choice, !!reduceMotion?.matches);
}

const readMotionChoice = (): MotionChoice => choice;

/** The user's pick, for the setting; what draws reads the level. */
export function useMotionChoice(): MotionChoice {
  return useSyncExternalStore(subscribeRootAttrs, readMotionChoice, readMotionChoice);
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
export async function saveMotionChoice(picked: MotionChoice) {
  applyMotionChoice(picked);
  await SaveMotionLevel(picked);
}
