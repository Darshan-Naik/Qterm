import { useSyncExternalStore } from "react";
import type { ExtensionInfo, ExtensionTheme } from "./types";

const THEME_STYLE_ID = "qterm-ext-theme-vars";

let activeThemeKey: string | null = null;
let activeThemeObj: (ExtensionTheme & { key?: string; extensionId?: string }) | null = null;
const themeListeners = new Set<() => void>();

function emitThemeChange() {
  for (const l of themeListeners) l();
}

export function subscribeExtensionTheme(onStoreChange: () => void): () => void {
  themeListeners.add(onStoreChange);
  return () => {
    themeListeners.delete(onStoreChange);
  };
}

export function getActiveExtensionThemeKey(): string | null {
  return activeThemeKey;
}

export function getActiveExtensionTheme(): (ExtensionTheme & { key?: string; extensionId?: string }) | null {
  return activeThemeObj;
}

export function useActiveExtensionThemeKey(): string | null {
  return useSyncExternalStore(subscribeExtensionTheme, getActiveExtensionThemeKey, getActiveExtensionThemeKey);
}

export function listExtensionThemes(
  extensions: ExtensionInfo[],
): Array<ExtensionTheme & { extensionId: string; extensionName: string; key: string }> {
  const out: Array<ExtensionTheme & { extensionId: string; extensionName: string; key: string }> = [];
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    for (const theme of ext.contributes?.themes || []) {
      out.push({
        ...theme,
        extensionId: ext.id,
        extensionName: ext.name,
        key: `${ext.id}:${theme.id}`,
      });
    }
  }
  return out;
}

/** Apply an extension theme's CSS variables onto :root. Pass null to clear. */
export function applyExtensionTheme(theme: (ExtensionTheme & { key?: string; extensionId?: string }) | null) {
  let style = document.getElementById(THEME_STYLE_ID) as HTMLStyleElement | null;
  if (!theme) {
    style?.remove();
    if (activeThemeKey !== null || activeThemeObj !== null) {
      activeThemeKey = null;
      activeThemeObj = null;
      emitThemeChange();
    }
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
  const nextKey = theme.key ?? (theme.extensionId ? `${theme.extensionId}:${theme.id}` : theme.id);
  activeThemeObj = theme;
  if (activeThemeKey !== nextKey) {
    activeThemeKey = nextKey;
    emitThemeChange();
  }
}

export function findExtensionTheme(
  extensions: ExtensionInfo[],
  themeId: string,
): (ExtensionTheme & { extensionId: string; key: string }) | null {
  for (const ext of extensions) {
    if (!ext.enabled) continue;
    const found = ext.contributes?.themes?.find((t) => t.id === themeId);
    if (found) return { ...found, extensionId: ext.id, key: `${ext.id}:${found.id}` };
  }
  return null;
}
