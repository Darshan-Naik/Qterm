import { useSyncExternalStore } from "react";

/**
 * One MutationObserver on <html> for every reader of its attributes (theme
 * class, data-motion, data-narrow). Orbs and bot faces render in many rows; a shared
 * observer keeps that to a single callback per change instead of one each.
 */
const listeners = new Set<() => void>();
let observer: MutationObserver | null = null;

export function subscribeRootAttrs(onChange: () => void): () => void {
  listeners.add(onChange);
  if (!observer && typeof document !== "undefined") {
    observer = new MutationObserver(() => {
      for (const l of listeners) l();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-motion", "data-motion-choice", "data-narrow"],
    });
  }
  return () => {
    listeners.delete(onChange);
    if (!listeners.size && observer) {
      observer.disconnect();
      observer = null;
    }
  };
}

/** Whether the app is drawn dark right now (the `dark` class on <html>). */
export function isRootDark(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("dark");
}

/** Whether the app is drawn dark, whatever put it there: the pick, the Mac or an extension's theme. */
export function useRootDark(): boolean {
  return useSyncExternalStore(subscribeRootAttrs, isRootDark, isRootDark);
}
