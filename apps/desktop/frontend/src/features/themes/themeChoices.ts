import { useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import { getActiveExtensions, useActiveExtensions } from "@/features/extensions/store";
import { pickExtensionTheme } from "@/features/extensions/pickTheme";
import { applyExtensionTheme, listExtensionThemes, useActiveExtensionThemeKey } from "@/features/extensions/themes";
import { uiStore, useUI } from "@/store/store";
import { isThemeMode } from "@/store/types";
import { SaveTheme } from "../../../wailsjs/go/main/App";
import { BUILTIN_THEMES } from "./builtinThemes";

/**
 * Every theme there is to pick, as one list: the built-in ones, then those
 * from extensions that are on. Settings, the app menu, the command palette and
 * the system menu all draw from it, so they offer the same themes.
 */
export type ThemeChoice = {
  /** A built-in theme's id, or an extension theme's `<extension>:<theme>`. */
  key: string;
  label: string;
  /** The extension it comes from. */
  source?: string;
  icon?: LucideIcon;
  keywords?: string[];
};

const BUILTIN_CHOICES: ThemeChoice[] = BUILTIN_THEMES.map(({ id, label, icon, keywords }) => ({
  key: id,
  label,
  icon,
  keywords,
}));

export function useThemeChoices(): { current: string; builtin: ThemeChoice[]; extensions: ThemeChoice[] } {
  const theme = useUI((s) => s.theme);
  const activeKey = useActiveExtensionThemeKey();
  const installed = useActiveExtensions();
  return useMemo(() => {
    const extensions = listExtensionThemes(installed).map((t) => ({
      key: t.key,
      label: t.label,
      source: t.extensionName,
    }));
    const current = activeKey && extensions.some((t) => t.key === activeKey) ? activeKey : theme;
    return { current, builtin: BUILTIN_CHOICES, extensions };
  }, [theme, activeKey, installed]);
}

/**
 * Puts a theme on in this window without saving it. False when there is no
 * such theme. `following` another window: an extension's theme that went off
 * with its extension stays the pick, to go back on with it.
 */
export function showThemeChoice(key: string, following = false): boolean {
  if (isThemeMode(key)) {
    applyExtensionTheme(null, following);
    // useThemeSync draws it.
    uiStore.set({ theme: key });
    return true;
  }
  const found = listExtensionThemes(getActiveExtensions()).find((t) => t.key === key);
  if (!found) return false;
  applyExtensionTheme(found);
  return true;
}

/** The user's pick. A built-in theme takes an extension's off. */
export function applyThemeChoice(key: string) {
  const extensionTheme = listExtensionThemes(getActiveExtensions()).find((t) => t.key === key);
  if (extensionTheme) pickExtensionTheme(extensionTheme);
  else if (showThemeChoice(key) && isThemeMode(key)) void SaveTheme(key).catch(() => undefined);
}
