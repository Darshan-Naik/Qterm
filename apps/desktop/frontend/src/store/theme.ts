import { SaveTheme } from "../../wailsjs/go/main/App";
import { uiStore } from "./store";
import type { ThemeMode } from "./types";

const THEME_MODERN_DARK_CLASS = "theme-modern-dark";

export function isDarkTheme(theme: ThemeMode): boolean {
  if (theme === "dark" || theme === "modern-dark") return true;
  if (theme === "light") return false;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  const dark = isDarkTheme(theme);
  root.classList.toggle("dark", dark);
  root.classList.toggle(THEME_MODERN_DARK_CLASS, theme === "modern-dark");
  // Native form controls (number spinners, <select> arrows) follow color-scheme.
  root.style.colorScheme = dark ? "dark" : "light";
}

/** Apply, persist, and keep the store in sync. */
export function setThemeMode(theme: ThemeMode) {
  uiStore.set({ theme });
  applyTheme(theme);
  void SaveTheme(theme);
}
