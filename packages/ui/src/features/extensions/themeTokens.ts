import type { ExtensionFontFace, ExtensionFonts, ExtensionInfo, ExtensionTheme } from "./types";

// What an extension theme or font contribution turns into: CSS custom
// properties and @font-face rules. Pure, so it can be tested without a DOM.
// Every value was checked when the manifest was read; checked again here
// because it reaches a <style> element.

export type CssDeclaration = [name: string, value: string];

const TOKEN_NAME = /^[a-z0-9][a-z0-9-]*$/i;
const FAMILY = /^[\p{L}\p{N} ._+-]{1,64}$/u;

/** A value fit to sit in a custom property: nothing that closes the rule or the tag. */
export function isSafeCssValue(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "" && !/[;{}<>\\]/.test(value);
}

function tokenName(key: string): string | null {
  const bare = key.replace(/^--/, "");
  return TOKEN_NAME.test(bare) ? `--${bare}` : null;
}

/** The custom properties a theme sets: colours, terminal entries, fonts and radius. */
export function themeDeclarations(theme: Pick<ExtensionTheme, "colors" | "terminal" | "fonts" | "radius">): CssDeclaration[] {
  const out: CssDeclaration[] = [];
  const push = (name: string | null, value: unknown) => {
    if (name && isSafeCssValue(value)) out.push([name, value.trim()]);
  };
  for (const [key, value] of Object.entries(theme.colors || {})) push(tokenName(key), value);
  for (const [key, value] of Object.entries(theme.terminal || {})) {
    push(key.startsWith("--") ? tokenName(key) : tokenName(`terminal-${key}`), value);
  }
  push("--font-sans", theme.fonts?.sans);
  push("--font-mono", theme.fonts?.mono);
  push("--radius", theme.radius);
  return out;
}

/** `selector { --a: b; ... }`, or "" with nothing to set. */
export function declarationsCss(selector: string, declarations: CssDeclaration[]): string {
  if (declarations.length === 0) return "";
  return `${selector} { ${declarations.map(([n, v]) => `${n}: ${v};`).join(" ")} }`;
}

const FORMATS: Record<string, string> = { woff2: "woff2", woff: "woff", ttf: "truetype", otf: "opentype" };

/** @font-face rules for font files, each at the address `urlFor` gives it. */
export function fontFaceCss(faces: ExtensionFontFace[], urlFor: (file: string) => string): string {
  const rules: string[] = [];
  for (const face of faces) {
    if (!FAMILY.test(face.family || "")) continue;
    const url = urlFor(face.file);
    if (!url || /["\\\n]/.test(url)) continue;
    const format = FORMATS[(face.file.split(".").pop() || "").toLowerCase()];
    if (!format) continue;
    const parts = [`font-family: "${face.family}"`, `src: url("${url}") format("${format}")`, "font-display: swap"];
    if (face.weight && /^(normal|bold|[1-9]00)( [1-9]00)?$/.test(face.weight)) parts.push(`font-weight: ${face.weight}`);
    if (face.style && /^(normal|italic|oblique)$/.test(face.style)) parts.push(`font-style: ${face.style}`);
    rules.push(`@font-face { ${parts.join("; ")}; }`);
  }
  return rules.join("\n");
}

export type ContributedFonts = {
  fonts: Pick<ExtensionFonts, "sans" | "mono" | "terminal">;
  faces: Array<{ extensionId: string; rev?: number; face: ExtensionFontFace }>;
};

/** Fonts enabled extensions set outside a theme. If two set the same one, the later wins. */
export function contributedFonts(extensions: ExtensionInfo[]): ContributedFonts {
  const out: ContributedFonts = { fonts: {}, faces: [] };
  for (const ext of extensions) {
    const fonts = ext.enabled ? ext.contributes?.fonts : undefined;
    if (!fonts) continue;
    if (fonts.sans) out.fonts.sans = fonts.sans;
    if (fonts.mono) out.fonts.mono = fonts.mono;
    if (fonts.terminal) out.fonts.terminal = fonts.terminal;
    for (const face of fonts.faces || []) out.faces.push({ extensionId: ext.id, rev: ext.rev, face });
  }
  return out;
}

/** The terminal's font: the theme's, else one an extension sets, else ours. */
export function terminalFontFor(
  themeFonts: ExtensionFonts | undefined | null,
  contributed: Pick<ExtensionFonts, "terminal">,
  fallback: string,
): string {
  for (const font of [themeFonts?.terminal, contributed.terminal]) {
    if (isSafeCssValue(font)) return font.trim();
  }
  return fallback;
}

/**
 * Address of a file an extension ships, on the local asset server. The token
 * goes in the path, not the query, so relative url()s in a stylesheet served
 * from here carry it too.
 */
export function extensionAssetUrl(
  base: string,
  token: string,
  extensionId: string,
  file: string,
  /** The extension's revision: a reload changes the address, which is what re-reads the file. */
  rev = 0,
): string {
  if (!base) return "";
  const prefix = token ? `${base}/t/${encodeURIComponent(token)}` : base;
  const path = file
    .replace(/^\//, "")
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  return `${prefix}/ext/${encodeURIComponent(extensionId)}/${path}${rev ? `?v=${rev}` : ""}`;
}
