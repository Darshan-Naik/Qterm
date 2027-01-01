import type { ThemeMode } from "./types";

/** The class a built-in theme sits on, beside `dark`, where it has a look of its own. */
export const THEME_CLASSES: Partial<Record<ThemeMode, string>> = {
  "modern-dark": "theme-modern-dark",
  "high-contrast": "theme-high-contrast",
};

export function isDarkTheme(theme: ThemeMode): boolean {
  if (theme === "light") return false;
  if (theme !== "system") return true;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function applyTheme(theme: ThemeMode) {
  const root = document.documentElement;
  const dark = isDarkTheme(theme);
  root.classList.toggle("dark", dark);
  for (const [id, name] of Object.entries(THEME_CLASSES)) root.classList.toggle(name, theme === id);
  // Native form controls (number spinners, <select> arrows) follow color-scheme.
  root.style.colorScheme = dark ? "dark" : "light";
}
