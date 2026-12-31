import { animate } from "motion/react";
import { move, readMotionLevel } from "./motion";

/** Frames in which rows come into view and take their real height, after which nothing shifts. */
const SETTLING_FRAMES = 4;

/**
 * Scrolls a list to one of its parts, which ends at its top. Where that is gets
 * measured on every frame: rows drawn on the way take another height than was
 * guessed, and a browser's own smooth scroll would stop where it used to be.
 * From far off it starts a screen away, since the way there says nothing.
 */
export function glideTo(list: HTMLElement, target: HTMLElement) {
  const box = () => list.getBoundingClientRect();
  // Rects may be in the app's zoomed pixels; scrolling is in the list's own.
  const zoom = box().height / list.offsetHeight || 1;
  const away = () => (target.getBoundingClientRect().top - box().top) / zoom;
  const put = (distance: number) => {
    list.scrollTop += away() - distance;
  };
  const settle = (frames = SETTLING_FRAMES) => {
    put(0);
    if (frames > 0) requestAnimationFrame(() => settle(frames - 1));
  };
  if (readMotionLevel() !== "full") return settle();

  const from = Math.max(-list.clientHeight, Math.min(list.clientHeight, away()));
  const gliding = animate(from, 0, {
    ...move,
    onUpdate: put,
    onComplete: () => {
      list.removeEventListener("wheel", stop);
      settle();
    },
  });
  // Scrolled meanwhile, it is the user's.
  const stop = () => gliding.stop();
  list.addEventListener("wheel", stop, { once: true, passive: true });
}
