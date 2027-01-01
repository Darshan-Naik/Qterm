import { useLayoutEffect, useRef } from "react";
import { readMotionLevel } from "@/lib/motion";

// The highlight that was showing last, wherever it is in the rail.
let shown: HTMLElement | null = null;

/**
 * One highlight that glides from the old active row to the new one. Each row
 * keeps its own span; when a row turns active its span starts where the
 * previous one was and transitions home, so nothing measures on scroll or
 * resize and only the two rows involved do any work.
 */
export function useSlidingHighlight<T extends HTMLElement>(active: boolean) {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    const prev = shown;
    shown = el;
    if (!prev || prev === el || !prev.isConnected) return;
    if (readMotionLevel() !== "full") return;
    const dy = prev.getBoundingClientRect().top - el.getBoundingClientRect().top;
    if (!dy) return;
    el.style.transition = "none";
    el.style.transform = `translateY(${dy}px)`;
    void el.offsetHeight;
    el.style.transition = "";
    el.style.transform = "";
  }, [active]);
  return ref;
}
