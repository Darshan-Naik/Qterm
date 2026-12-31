import { move, readMotionLevel } from "./motion";

const STOPS = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
const ease = (t: number) => 1 - (1 - t) ** 4;
let stopLast: (() => void) | null = null;

/** How far it travels at most: enough to see which way, short enough to stay on the page's rows. */
export const GLIDE_PX = 320;

/**
 * Scrolls `target` to the top of `scroller` in one short movement, over the last
 * stretch however far off it was. It aims at where the target is on each frame, so
 * rows measured on the way (a virtualized list) don't throw it off, and lets go when
 * the user scrolls. With less motion it is there at once.
 */
export function glideToTop(scroller: HTMLElement, target: HTMLElement) {
  stopLast?.();
  const off = () => target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  const before = scroller.scrollTop;
  scroller.scrollTop += off();
  if (readMotionLevel() !== "full") return;
  const there = scroller.scrollTop;
  const start = Math.sign(there - before) * Math.min(Math.abs(there - before), GLIDE_PX);
  if (!start) return;
  scroller.scrollTop = there - start;

  const scale = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--motion-scale")) || 1;
  const ms = move.duration * 1000 * scale;
  const from = performance.now();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const name of STOPS) window.removeEventListener(name, stop, true);
    if (stopLast === stop) stopLast = null;
  };
  // The end of the page may be nearer than the target's place: then that is the way there is.
  const short = off() - start;
  const step = () => {
    const t = Math.min(1, (performance.now() - from) / ms);
    if (!target.isConnected) {
      scroller.scrollTop = there;
      return stop();
    }
    scroller.scrollTop += off() - short - start * (1 - ease(t));
    if (t < 1) frame = requestAnimationFrame(step);
    else stop();
  };
  for (const name of STOPS) window.addEventListener(name, stop, { capture: true, passive: true });
  stopLast = stop;
  frame = requestAnimationFrame(step);
}
