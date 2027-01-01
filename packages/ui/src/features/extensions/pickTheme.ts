import { applyIconTheme } from "./iconThemes";
import { applyExtensionTheme, type ListedTheme } from "./themes";

/**
 * Puts an extension's theme on as the user's pick, with the file icons it is
 * paired with. The icons can be switched on their own after.
 */
export function pickExtensionTheme(theme: ListedTheme) {
  applyExtensionTheme(theme);
  if (theme.iconTheme) applyIconTheme(`${theme.extensionId}:${theme.iconTheme}`);
}
