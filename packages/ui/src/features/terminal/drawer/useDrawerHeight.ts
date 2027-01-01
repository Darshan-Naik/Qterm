import { useSyncExternalStore } from "react";
import { clampTerminalDrawerHeight } from "@/lib/terminalPanel";
import { UI_ZOOM_DEFAULT } from "@/store/defaults";
import { shownZoom, uiStore, useUI } from "@/store/ui";

/** The window's height in the app's own pixels, which its zoom scales. */
export const windowHeight = () => window.innerHeight / (shownZoom(uiStore.get().uiZoom) / UI_ZOOM_DEFAULT);

function onWindowResize(changed: () => void) {
  window.addEventListener("resize", changed);
  return () => window.removeEventListener("resize", changed);
}

/** The height the user gave the bottom panel, or as much of it as a shorter window has room for. */
export function useDrawerHeight(): number {
  const height = useUI((s) => s.terminalDrawerHeight);
  useUI((s) => s.uiZoom);
  // The height itself, so a window being resized only draws again once it is cut.
  return useSyncExternalStore(onWindowResize, () => clampTerminalDrawerHeight(height, windowHeight()));
}
