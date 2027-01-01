import type { ExtensionEditorTheme } from "@/features/extensions/types";

// A VS Code colour theme as the editor and code highlighting use it: its
// TextMate rules colour every language with a grammar, and the few left on
// Monaco's own tokenizer get the colour the theme gives the nearest scope.
// Pure (no Monaco, no DOM) so it can be tested on its own.

/** "#FFF" / "#ff7b72" to "ffffff" / "ff7b72", the form Monaco's rules take. */
export function normalizeColor(color: string | undefined | null): string | null {
  if (!color) return null;
  let hex = (color.startsWith("#") ? color.slice(1) : color).toLowerCase();
  if (hex.length === 3 || hex.length === 4) {
    hex = hex
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return /^[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex) ? hex : null;
}

/** Monaco's own token names and the TextMate scope whose colour each takes. */
export const MONARCH_SCOPES: ReadonlyArray<[token: string, scope: string]> = [
  ["comment", "comment"],
  ["keyword", "keyword"],
  ["string", "string"],
  ["string.escape", "constant.character.escape"],
  ["regexp", "string.regexp"],
  ["number", "constant.numeric"],
  ["constant", "constant.language"],
  ["type", "entity.name.type"],
  ["tag", "entity.name.tag"],
  ["metatag", "entity.name.tag"],
  ["attribute.name", "entity.other.attribute-name"],
  ["attribute.value", "string"],
  ["annotation", "meta.decorator"],
  ["variable", "variable"],
  ["predefined", "support.function"],
  ["invalid", "invalid"],
];

/**
 * The colour of the most specific plain selector matching `scope` (a rule for
 * "string" matches "string.regexp"). Descendant selectors are skipped: Monaco's
 * tokens carry no scope stack to test them against.
 */
export function scopeColor(editor: ExtensionEditorTheme, scope: string): string | null {
  let best: { length: number; color: string } | null = null;
  for (const rule of editor.tokenColors) {
    const color = normalizeColor(rule.settings.foreground);
    if (!color || !rule.scope) continue;
    for (const raw of rule.scope) {
      const selector = raw.trim();
      if (!selector || selector.includes(" ")) continue;
      if ((scope === selector || scope.startsWith(`${selector}.`)) && selector.length >= (best?.length ?? 0)) {
        best = { length: selector.length, color };
      }
    }
  }
  return best?.color ?? null;
}

export type MonarchRule = { token: string; foreground?: string };

/** Rules for Monaco's own tokens, led by the default text colour. */
export function monarchRules(editor: ExtensionEditorTheme, foreground?: string | null): MonarchRule[] {
  const fg = normalizeColor(foreground ?? editor.colors["editor.foreground"]);
  const rules: MonarchRule[] = fg ? [{ token: "", foreground: fg }] : [];
  for (const [token, scope] of MONARCH_SCOPES) {
    const color = scopeColor(editor, scope);
    if (color) rules.push({ token, foreground: color });
  }
  return rules;
}

/** The editor colours: `base` with the theme's on top, as Monaco reads them. */
export function editorColors(
  base: Record<string, string>,
  editor: ExtensionEditorTheme,
): Record<string, string> {
  const out = { ...base };
  for (const [key, value] of Object.entries(editor.colors)) {
    const hex = normalizeColor(value);
    if (hex) out[key] = `#${hex}`;
  }
  return out;
}

// Named after its contents, so a theme whose colours changed is a new name:
// Monaco and Shiki re-read it, and every cache keyed on the name lets the old go.
const names = new WeakMap<ExtensionEditorTheme, string>();
export function editorThemeName(editor: ExtensionEditorTheme): string {
  let name = names.get(editor);
  if (!name) {
    const text = JSON.stringify(editor);
    let hash = 5381;
    for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
    name = `qterm-ext-${(hash >>> 0).toString(36)}`;
    names.set(editor, name);
  }
  return name;
}

export type ShikiThemeInput = {
  name: string;
  type: "light" | "dark";
  colors: Record<string, string>;
  fg?: string;
  tokenColors: ExtensionEditorTheme["tokenColors"];
};

/** A Shiki theme from the editor colours, under `editorThemeName`. */
export function toShikiTheme(editor: ExtensionEditorTheme, dark: boolean): ShikiThemeInput {
  const fg = normalizeColor(editor.colors["editor.foreground"]);
  return {
    name: editorThemeName(editor),
    type: dark ? "dark" : "light",
    colors: editor.colors,
    ...(fg ? { fg: `#${fg}` } : {}),
    tokenColors: editor.tokenColors,
  };
}
