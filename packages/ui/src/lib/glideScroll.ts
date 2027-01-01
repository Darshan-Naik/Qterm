import { animate } from "motion/react";
import { move, readMotionLevel } from "./motion";

/** How far it travels at most: enough to see which way, short enough to stay on the page's rows. */
export const GLIDE_PX = 320;
/** Frames in which rows come into view and take their real height, after which nothing shifts. */
const SETTLING_FRAMES = 4;
const STOPS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

let stopLast: (() => void) | null = null;

/**
 * Scrolls `target` to the top of `scroller` in one short movement, over the last
 * stretch however far off it was. Where that is gets measured on every frame: rows
 * drawn on the way take another height than was guessed, and a browser's own smooth
 * scroll would stop where it used to be. It lets go when the user does anything, and
 * with less motion it is there at once.
 */
export function glideToTop(scroller: HTMLElement, target: HTMLElement) {
  stopLast?.();
  const box = () => scroller.getBoundingClientRect();
  // Rects may be in the app's zoomed pixels; scrolling is in the list's own.
  const zoom = box().height / scroller.offsetHeight || 1;
  const away = () => (target.getBoundingClientRect().top - box().top) / zoom;
  // A virtualized row can go while on the way; then it stays where it got to.
  const put = (distance: number) => {
    if (target.isConnected) scroller.scrollTop += away() - distance;
  };

  let frame = 0;
  let gliding: { stop: () => void } | null = null;
  const stop = () => {
    gliding?.stop();
    cancelAnimationFrame(frame);
    for (const name of STOPS) window.removeEventListener(name, stop, true);
    if (stopLast === stop) stopLast = null;
  };
  const settle = (frames = SETTLING_FRAMES) => {
    put(0);
    if (frames > 0) frame = requestAnimationFrame(() => settle(frames - 1));
    else stop();
  };
  for (const name of STOPS) window.addEventListener(name, stop, { capture: true, passive: true });
  stopLast = stop;

  if (readMotionLevel() !== "full") return settle();
  const from = Math.max(-GLIDE_PX, Math.min(GLIDE_PX, away()));
  gliding = animate(from, 0, { ...move, onUpdate: put, onComplete: () => settle() });
}
