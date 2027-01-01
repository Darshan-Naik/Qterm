import { useEffect } from "react";
import { useActiveExtensionTheme } from "@/features/extensions/themes";
import { applyTheme } from "@/store/theme";
import { useUI } from "@/store/store";
import { isThemeMode, type ThemeMode } from "@/store/types";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { useThemeKnown } from "./bootTheme";
import { showThemeChoice } from "./themeChoices";

/** The built-in theme an extension's is laid over: what its colours leave out comes from there. */
function extensionBase(base: string | undefined, picked: ThemeMode): ThemeMode {
  return base && isThemeMode(base) ? base : picked;
}

/** Keeps this window on the picked theme, and on the Mac's own light or dark while that is the pick. */
export function useThemeSync() {
  const picked = useUI((s) => s.theme);
  const extensionTheme = useActiveExtensionTheme();
  const theme = extensionTheme ? extensionBase(extensionTheme.base, picked) : picked;
  // Until the pick is known the window stays in the theme it started in.
  const known = useThemeKnown();

  useEffect(() => {
    if (!known) return;
    applyTheme(theme);
    if (theme !== "system") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const follow = () => applyTheme("system");
    media.addEventListener("change", follow);
    return () => media.removeEventListener("change", follow);
  }, [theme, known]);
}

/** A window that opens beside the main one follows its theme. */
export function useThemeFollow() {
  useEffect(() => {
    const off = EventsOn("theme:changed", (key?: string) => {
      if (key) showThemeChoice(key, true);
    });
    return () => off?.();
  }, []);
}

