import type { ExtensionInfo, ExtensionTheme } from "./types";

const THEME_STYLE_ID = "qterm-ext-theme-vars";

export function listExtensionThemes(extensions: ExtensionInfo[]): Array<ExtensionTheme & { extensionId: string }> {
  const out: Array<ExtensionTheme & { extensionId: string }> = [];
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    for (const theme of ext.contributes?.themes || []) {
      out.push({ ...theme, extensionId: ext.id });
    }
  }
  return out;
}

/** Apply an extension theme's CSS variables onto :root. */
export function applyExtensionTheme(theme: ExtensionTheme | null) {
  let style = document.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!theme) {
    style?.remove();
    return;
  }
  if (!style) {
    style = document.createElement("style");
    style.id = THEME_STYLE_ID;
    document.head.appendChild(style);
  }
  const lines: string[] = [];
  for (const [key, value] of Object.entries(theme.colors || {})) {
    const name = key.startsWith("--") ? key : `--${key}`;
    lines.push(`${name}: ${value};`);
  }
  for (const [key, value] of Object.entries(theme.terminal || {})) {
    const name = key.startsWith("--") ? key : `--terminal-${key}`;
    lines.push(`${name}: ${value};`);
  }
  style.textContent = `:root { ${lines.join(" ")} }`;
}

export function findExtensionTheme(
  extensions: ExtensionInfo[],
  themeId: string,
): ExtensionTheme | null {
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    const found = ext.contributes?.themes?.find((t) => t.id === themeId);
    if (found) return found;
  }
  return null;
}
