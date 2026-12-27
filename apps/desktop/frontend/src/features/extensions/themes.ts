import { useSyncExternalStore } from "react";
import { readDevice, writeDevice } from "@/lib/deviceStore";
import {
  contributedFonts,
  declarationsCss,
  extensionAssetUrl,
  fontFaceCss,
  themeDeclarations,
  type ContributedFonts,
} from "./themeTokens";
import type { ExtensionEditorTheme, ExtensionFontFace, ExtensionInfo, ExtensionTheme } from "./types";

const THEME_STYLE_ID = "qterm-ext-theme-vars";
const THEME_SHEET_ID = "qterm-ext-theme-sheet";
const FONTS_STYLE_ID = "qterm-ext-fonts";
// The picked theme, per device. Older builds saved the bare theme id.
const SAVED_THEME_KEY = "qterm.extThemeId";

function readSavedTheme(): string {
  return readDevice(SAVED_THEME_KEY) || "";
}

type ActiveTheme = ExtensionTheme & { key?: string; extensionId?: string; rev?: number };

let activeThemeKey: string | null = null;
let activeThemeObj: ActiveTheme | null = null;
const themeListeners = new Set<() => void>();

// The asset server's address, set by the extension store; theme sheets and
// font files are served from it.
let assetUrl = "";
let assetToken = "";

let fonts: ContributedFonts = { fonts: {}, faces: [] };
let fontsCssText = "";
const fontListeners = new Set<() => void>();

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

export function getActiveExtensionTheme(): ActiveTheme | null {
  return activeThemeObj;
}

export function useActiveExtensionThemeKey(): string | null {
  return useSyncExternalStore(subscribeExtensionTheme, getActiveExtensionThemeKey, getActiveExtensionThemeKey);
}

/** The extension theme that is on; a new object whenever its look changes. */
export function useActiveExtensionTheme(): ActiveTheme | null {
  return useSyncExternalStore(subscribeExtensionTheme, getActiveExtensionTheme, getActiveExtensionTheme);
}

function getActiveEditorTheme(): ExtensionEditorTheme | null {
  return activeThemeObj?.editorTheme ?? null;
}

/** The active theme's code colours, if it brings any. */
export function useActiveEditorTheme(): ExtensionEditorTheme | null {
  return useSyncExternalStore(subscribeExtensionTheme, getActiveEditorTheme, getActiveEditorTheme);
}

export type ListedTheme = ExtensionTheme & { extensionId: string; extensionName: string; key: string; rev: number };

/** Every theme these extensions bring; callers pass the ones that are on. */
export function listExtensionThemes(extensions: ExtensionInfo[]): ListedTheme[] {
  const out: ListedTheme[] = [];
  for (const ext of extensions) {
    for (const theme of ext.contributes?.themes || []) {
      out.push({
        ...theme,
        extensionId: ext.id,
        extensionName: ext.name,
        key: `${ext.id}:${theme.id}`,
        rev: ext.rev,
      });
    }
  }
  return out;
}

function ensureStyle(id: string): HTMLStyleElement {
  let style = document.getElementById(id) as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement("style");
    style.id = id;
    document.head.appendChild(style);
  }
  return style;
}

function facesCss(extensionId: string, rev: number | undefined, faces: ExtensionFontFace[]): string {
  return fontFaceCss(faces, (file) => extensionAssetUrl(assetUrl, assetToken, extensionId, file, rev));
}

// Settles once the theme's stylesheet has loaded (or failed to), so the
// terminal measures its cells in the fonts the sheet brings.
let sheetSettled: Promise<void> = Promise.resolve();
export function whenExtensionThemeStyled(): Promise<void> {
  return sheetSettled;
}

function applyThemeSheet(theme: ActiveTheme | null) {
  const href =
    theme?.style && theme.extensionId ? extensionAssetUrl(assetUrl, assetToken, theme.extensionId, theme.style, theme.rev) : "";
  const link = document.getElementById(THEME_SHEET_ID) as HTMLLinkElement | null;
  if (!href) {
    link?.remove();
    sheetSettled = Promise.resolve();
    return;
  }
  if (link?.getAttribute("href") === href) return;
  link?.remove();
  const next = document.createElement("link");
  next.id = THEME_SHEET_ID;
  next.rel = "stylesheet";
  sheetSettled = new Promise((resolve) => {
    next.onload = () => resolve();
    next.onerror = () => resolve();
  });
  next.href = href;
  // After the theme's variables, so the sheet can override what they set.
  document.head.appendChild(next);
}

function themeCss(theme: ActiveTheme): string {
  const faces = theme.extensionId ? facesCss(theme.extensionId, theme.rev, theme.fonts?.faces || []) : "";
  return [faces, themeVarsCss(theme)].filter(Boolean).join("\n");
}

/** Over the built-in theme it is laid on, whose rules name up to two classes. */
function themeVarsCss(theme: ActiveTheme): string {
  return declarationsCss(":root:root:root", themeDeclarations(theme));
}

/**
 * The active theme's variables and the fonts extensions set, for the next
 * launch to start in. Not the files they load: those are at another address
 * by then.
 */
export function extensionThemeVars(): string {
  return [
    declarationsCss(":where(:root)", themeDeclarations({ colors: {}, fonts: fonts.fonts })),
    activeThemeObj ? themeVarsCss(activeThemeObj) : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Apply an extension theme's CSS variables, fonts and stylesheet. Pass null to
 * clear; `keepSaved` then leaves it as the pick, to go back on later.
 */
export function applyExtensionTheme(theme: ActiveTheme | null, keepSaved = false) {
  const root = document.documentElement;
  if (!theme) {
    if (!keepSaved) writeDevice(SAVED_THEME_KEY, null);
    document.getElementById(THEME_STYLE_ID)?.remove();
    applyThemeSheet(null);
    delete root.dataset.chatReplies;
    if (activeThemeKey !== null || activeThemeObj !== null) {
      activeThemeKey = null;
      activeThemeObj = null;
      emitThemeChange();
    }
    return;
  }
  ensureStyle(THEME_STYLE_ID).textContent = themeCss(theme);
  applyThemeSheet(theme);
  // Replies are flat; a theme that colours them gets them as cards.
  if (theme.colors?.["chat-assistant"]) root.dataset.chatReplies = "card";
  else delete root.dataset.chatReplies;
  const nextKey = theme.key ?? (theme.extensionId ? `${theme.extensionId}:${theme.id}` : theme.id);
  const changed = activeThemeKey !== nextKey || activeThemeObj !== theme;
  activeThemeObj = theme;
  activeThemeKey = nextKey;
  writeDevice(SAVED_THEME_KEY, nextKey);
  if (changed) emitThemeChange();
}

/**
 * Keeps the active theme in step with a reload of its extension (new colours,
 * fonts or editor theme), and puts the saved one back on at launch. One whose
 * extension is off comes off with it, and goes back on when it returns.
 */
export function resyncActiveExtensionTheme(extensions: ExtensionInfo[]) {
  const current = activeThemeObj;
  if (!current || !activeThemeKey) {
    const saved = readSavedTheme();
    const themes = saved ? listExtensionThemes(extensions) : [];
    const found = themes.find((t) => t.key === saved) || themes.find((t) => t.id === saved);
    if (found) applyExtensionTheme(found);
    // What the last launch left to start in, from a theme that is gone or off.
    else document.getElementById(THEME_STYLE_ID)?.remove();
    return;
  }
  const next = listExtensionThemes(extensions).find((t) => t.key === activeThemeKey);
  if (!next) applyExtensionTheme(null, true);
  else if (JSON.stringify(next) !== JSON.stringify(current)) applyExtensionTheme(next);
}

// ── Fonts set outside a theme ───────────────────────────────────────────────

export function subscribeExtensionFonts(onChange: () => void): () => void {
  fontListeners.add(onChange);
  return () => {
    fontListeners.delete(onChange);
  };
}

export function getContributedFonts(): ContributedFonts {
  return fonts;
}

function fontsCss(): string {
  const faces = fonts.faces.map(({ extensionId, rev, face }) => facesCss(extensionId, rev, [face]));
  // :where() keeps these below a theme's own :root, whichever is added first.
  const vars = declarationsCss(":where(:root)", themeDeclarations({ colors: {}, fonts: fonts.fonts }));
  return [...faces, vars].filter(Boolean).join("\n");
}

function writeFontsStyle() {
  const css = fontsCss();
  if (css) ensureStyle(FONTS_STYLE_ID).textContent = css;
  else document.getElementById(FONTS_STYLE_ID)?.remove();
  return css;
}

/** Puts on the fonts enabled extensions contribute. */
export function syncContributedFonts(extensions: ExtensionInfo[]) {
  fonts = contributedFonts(extensions);
  const css = writeFontsStyle();
  if (css === fontsCssText) return;
  fontsCssText = css;
  for (const l of fontListeners) l();
}

/** The asset server's address changed: re-link what is served from it. */
export function setThemeAssetBase(url: string, token: string) {
  if (url === assetUrl && token === assetToken) return;
  assetUrl = url;
  assetToken = token;
  if (activeThemeObj) {
    ensureStyle(THEME_STYLE_ID).textContent = themeCss(activeThemeObj);
    applyThemeSheet(activeThemeObj);
  }
  fontsCssText = writeFontsStyle();
}
