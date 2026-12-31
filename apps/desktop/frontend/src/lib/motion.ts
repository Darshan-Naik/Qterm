import { useSyncExternalStore } from "react";
import { SaveMotionLevel } from "../../wailsjs/go/main/App";
import { DEFAULT_MOTION_CHOICE, MOTION_CHOICES, type MotionChoice, type MotionLevel } from "@/store/defaults";
import { subscribeRootAttrs } from "./rootAttrs";

export type { MotionChoice, MotionLevel };

// The app's timings, in seconds, on one curve; globals.css has the same as
// --motion-quick and --motion-move. A transition a component passes itself
// overrides MotionConfig's, so these read the Motion setting as they start:
// off, and they are done at once.
const SCALE: Record<MotionLevel, number> = { full: 1, reduced: 0.5, off: 0 };
const timed = (seconds: number) => ({
  get duration(): number {
    return seconds * SCALE[readMotionLevel()];
  },
  ease: [0.2, 0.8, 0.2, 1] as const,
});

/** Something appearing where you are looking: a menu, a fade. */
export const quick = timed(0.14);

/** Something travelling to a new place: a row, a pane, a page. */
export const move = timed(0.22);

/**
 * What chases a moving target, like a highlight under the pointer: a spring
 * carries its speed into the next one instead of starting over.
 */
export const follow = { type: "spring", stiffness: 520, damping: 38 } as const;

const OPEN = { height: "auto", opacity: 1 } as const;
const SHUT = { height: 0, opacity: 0 } as const;
const HIDDEN = { opacity: 0 } as const;
const SHOWN = { opacity: 1 } as const;
const inFull = () => readMotionLevel() === "full";

/**
 * Content folding open and shut in place, so what is below moves with it; with
 * less motion it only fades. Put on a wrapper that clips while it moves (see Reveal).
 */
export const fold = {
  get initial() {
    return inFull() ? SHUT : HIDDEN;
  },
  get animate() {
    return inFull() ? OPEN : SHOWN;
  },
  get exit() {
    return inFull() ? SHUT : HIDDEN;
  },
  get transition() {
    return inFull() ? move : quick;
  },
};

/** Something arriving or leaving where it can't be clipped. */
export const fade = { initial: HIDDEN, animate: SHOWN, exit: HIDDEN, transition: quick };

const RISING = { opacity: 0, y: 4 } as const;
const RISEN = { opacity: 1, y: 0 } as const;

/** A page taking the place of another: it fades in and rises a little; with less motion it only fades. */
export const arrive = {
  get initial() {
    return inFull() ? RISING : HIDDEN;
  },
  get animate() {
    return inFull() ? RISEN : SHOWN;
  },
  transition: quick,
};

/** A chevron turning as its content folds. */
export const CHEVRON_TURN = "transition-transform duration-(--motion-quick) ease-snappy";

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
