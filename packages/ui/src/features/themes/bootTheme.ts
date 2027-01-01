import { useSyncExternalStore } from "react";
import { useExtensionsReady } from "@/features/extensions/store";
import { extensionThemeVars, getActiveExtensionTheme } from "@/features/extensions/themes";
import { writeDeviceJSON } from "@/lib/deviceStore";
import { uiStore } from "@/store/store";
import { THEME_CLASSES } from "@/store/theme";

// The pick lives in the app's config and an extension's theme in its files;
// both take a moment to read. So a window starts in the theme as it was last
// drawn (the script in index.html), and stays in it until they are read.

const KEY = "qterm.bootTheme";

/** Keeps the theme on screen for the next window to start in, and a browser's own bars in its colour. */
export function saveBootTheme() {
  const { classList } = document.documentElement;
  const bar = getComputedStyle(document.documentElement).getPropertyValue("--titlebar").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bar);
  writeDeviceJSON(KEY, {
    system: !getActiveExtensionTheme() && uiStore.get().theme === "system",
    dark: classList.contains("dark"),
    look: Object.values(THEME_CLASSES).find((name) => classList.contains(name)) ?? "",
    css: extensionThemeVars(),
    bar,
  });
}

const booted = document.documentElement.dataset.themeBooted;
let read = false;
const listeners = new Set<() => void>();

/** The user's pick is in the store, or could not be read. */
export function markThemeRead() {
  if (read) return;
  read = true;
  for (const l of listeners) l();
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  return () => {
    listeners.delete(onChange);
  };
}

const isRead = (): boolean => read;

/** Whether the theme to draw is known; until then what the window started in stands. */
export function useThemeKnown(): boolean {
  const configRead = useSyncExternalStore(subscribe, isRead, isRead);
  const extensionsReady = useExtensionsReady();
  if (!booted) return true;
  return configRead && (booted !== "extension" || extensionsReady);
}
