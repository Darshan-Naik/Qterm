import { useSyncExternalStore } from "react";
import { subscribeRootAttrs } from "./rootAttrs.ts";

// A page as wide as a phone: one pane, the sidebars over it, and a title bar of
// what one needs. By width alone, whatever it runs on. app/followNarrow.ts decides
// and says so on <html data-narrow>, which the `narrow:` classes and these read.

/** Up to this wide. The Mac's own windows can't be made this small (MinWidth in main.go). */
export const NARROW_MAX_PX = 600;

export const isNarrow = (): boolean =>
  typeof document !== "undefined" && document.documentElement.hasAttribute("data-narrow");

export function useNarrow(): boolean {
  return useSyncExternalStore(subscribeRootAttrs, isNarrow, isNarrow);
}

const coarse = typeof window === "undefined" ? null : window.matchMedia?.("(pointer: coarse)");

/** Worked with a finger: what is typed comes from a keyboard on the screen. The `pointer-coarse:` classes say the same. */
export const isTouch = (): boolean => !!coarse?.matches;
