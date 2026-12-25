import { useCallback, useEffect, useRef, type RefObject } from "react";

/** How long after a wheel, touch or key a scroll is still put down to it. */
const INPUT_MS = 250;
const UP_KEYS = new Set(["ArrowUp", "PageUp", "Home", " "]);

/** Tells whether the reader is behind the scrolling of an element right now. */
export function useReaderInput(ref: RefObject<HTMLElement | null>): () => boolean {
  const last = useRef(-Infinity);
  const holding = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const noted = () => {
      last.current = performance.now();
    };
    const wheel = (e: WheelEvent) => {
      if (e.deltaY < 0) noted();
    };
    const key = (e: KeyboardEvent) => {
      if (UP_KEYS.has(e.key)) noted();
    };
    // Dragging the scroll bar, or a selection past the top edge.
    const press = () => {
      holding.current = true;
    };
    const release = () => {
      if (holding.current) noted();
      holding.current = false;
    };
    el.addEventListener("wheel", wheel, { passive: true });
    el.addEventListener("touchmove", noted, { passive: true });
    el.addEventListener("keydown", key);
    el.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    return () => {
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("touchmove", noted);
      el.removeEventListener("keydown", key);
      el.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
    };
  }, [ref]);

  return useCallback(() => holding.current || performance.now() - last.current < INPUT_MS, []);
}
