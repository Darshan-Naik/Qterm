import { useEffect, useMemo } from "react";
import { Monitor, Moon, MoonStar, Sun, type LucideIcon } from "lucide-react";
import { isDarkTheme, isThemeMode, setThemeMode, uiStore, useUI, type ThemeMode } from "@/store/ui";
import { SyncMenuThemes } from "../../../wailsjs/go/main/App";
import { getExtensions, useAppExtensions } from "./store";
import { applyExtensionTheme, listExtensionThemes, useActiveExtensionThemeKey } from "./themes";

// Every theme there is to pick, as one list: the built-in ones, then those
// from extensions that are on. Settings, the sidebar menus and View > Theme
// all draw from it, so they offer the same themes.

export type ThemeChoice = { key: string; label: string };

export const BUILTIN_THEMES: { id: ThemeMode; label: string; icon: LucideIcon }[] = [
  { id: "system", label: "System", icon: Monitor },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "modern-dark", label: "Modern Dark", icon: MoonStar },
  { id: "light", label: "Light", icon: Sun },
];

/** The extension themes that are on, and the theme in force (a mode or an extension theme's key). */
export function useThemeChoices(): { current: string; extensions: ThemeChoice[] } {
  const mode = useUI((s) => s.theme);
  const activeKey = useActiveExtensionThemeKey();
  const installed = useAppExtensions();
  const extensions = useMemo(
    () => listExtensionThemes(installed).map((t) => ({ key: t.key, label: t.label })),
    [installed],
  );
  const current = activeKey && extensions.some((t) => t.key === activeKey) ? activeKey : mode;
  return { current, extensions };
}

/** Puts on a built-in theme (by mode) or an extension theme (by key). */
export function applyThemeChoice(key: string) {
  if (isThemeMode(key)) {
    applyExtensionTheme(null);
    setThemeMode(key);
    return;
  }
  const theme = listExtensionThemes(getExtensions()).find((t) => t.key === key);
  if (!theme) return;
  // Under a mode of its own lightness, so what it doesn't colour matches it.
  const light = theme.base === "light";
  if (isDarkTheme(uiStore.get().theme) === light) {
    setThemeMode(light ? "light" : isThemeMode(theme.base) ? theme.base : "dark");
  }
  applyExtensionTheme(theme);
}

/** Keeps View > Theme listing and marking the same themes as the app. Main window only. */
export function useMenuThemeSync() {
  const { current, extensions } = useThemeChoices();
  useEffect(() => {
    void SyncMenuThemes(current, extensions).catch(() => undefined);
  }, [current, extensions]);
}
