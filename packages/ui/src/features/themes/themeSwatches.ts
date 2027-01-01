import { useMemo, type CSSProperties } from "react";
import { useActiveExtensions } from "@/features/extensions/store";
import { listExtensionThemes } from "@/features/extensions/themes";
import { themeDeclarations } from "@/features/extensions/themeTokens";
import { THEME_CLASSES } from "@/store/theme";
import { isThemeMode, type ThemeMode } from "@/store/types";
import { useThemeChoices } from "./themeChoices";

/** A theme with enough of its own palette to draw a piece of the app in it. */
export type ThemeSwatch = {
  key: string;
  label: string;
  /** The classes its palette hangs on; two of them for one that is light by day and dark by night. */
  looks: string[];
  /** What an extension's changes on top. */
  vars?: CSSProperties;
};

const lookOf = (theme: ThemeMode): string =>
  theme === "light" ? "light" : ["dark", THEME_CLASSES[theme]].filter(Boolean).join(" ");

export function useThemeSwatches(): { current: string; swatches: ThemeSwatch[] } {
  const { current, builtin } = useThemeChoices();
  const extensions = useActiveExtensions();
  return useMemo(() => {
    const swatches: ThemeSwatch[] = [
      ...builtin.map(({ key, label }) => ({
        key,
        label,
        looks: key === "system" ? ["light", "dark"] : [lookOf(key as ThemeMode)],
      })),
      ...listExtensionThemes(extensions).map((theme) => ({
        key: theme.key,
        label: theme.label,
        looks: [lookOf(isThemeMode(theme.base) ? theme.base : "dark")],
        vars: Object.fromEntries(themeDeclarations(theme)) as CSSProperties,
      })),
    ];
    return { current, swatches };
  }, [current, builtin, extensions]);
}
