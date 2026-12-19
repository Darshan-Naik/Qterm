import { createHighlighterCore, type HighlighterCore, type ThemeRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { bundledLanguages } from "shiki/langs";
import darkPlus from "shiki/themes/dark-plus.mjs";
import lightPlus from "shiki/themes/light-plus.mjs";
import type { ExtensionEditorTheme } from "@/features/extensions/types";
import { editorThemeName, toShikiTheme } from "@/lib/monaco/vscodeTheme";

export type HighlightToken = {
  content: string;
  color?: string;
  fontStyle?: number;
};

export type HighlightLine = HighlightToken[];

const MAX_CODE_CHARS = 50_000;
const MAX_CACHE_ENTRIES = 200;

const LANG_ALIASES: Record<string, string> = {
  ts: "typescript",
  tsx: "tsx",
  js: "javascript",
  jsx: "jsx",
  mjs: "javascript",
  cjs: "javascript",
  py: "python",
  rb: "ruby",
  rs: "rust",
  go: "go",
  golang: "go",
  sh: "shellscript",
  bash: "shellscript",
  zsh: "shellscript",
  shell: "shellscript",
  yml: "yaml",
  yaml: "yaml",
  md: "markdown",
  markdown: "markdown",
  dockerfile: "docker",
  cs: "csharp",
  "c#": "csharp",
  "c++": "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  h: "c",
  kt: "kotlin",
  kts: "kotlin",
  ps1: "powershell",
  pwsh: "powershell",
  json5: "jsonc",
  gql: "graphql",
  protobuf: "proto",
  objc: "objective-c",
  tf: "hcl",
  terraform: "hcl",
  sol: "solidity",
  ex: "elixir",
  exs: "elixir",
  clj: "clojure",
  hs: "haskell",
  pl: "perl",
  svg: "xml",
};

type BundledLangKey = keyof typeof bundledLanguages;

const tokenCache = new Map<string, HighlightLine[]>();
let highlighterPromise: Promise<HighlighterCore> | null = null;
const loadedLangs = new Set<string>();
const loadingLangs = new Map<string, Promise<boolean>>();

function resolveLang(raw: string): BundledLangKey | null {
  const key = raw.trim().toLowerCase();
  if (!key || key === "text" || key === "txt" || key === "plain" || key === "plaintext") return null;
  const mapped = LANG_ALIASES[key] ?? key;
  return mapped in bundledLanguages ? (mapped as BundledLangKey) : null;
}

// An extension theme's editor colours, when one is on; else the built-in
// theme for light or dark.
function themeName(dark: boolean, editor?: ExtensionEditorTheme | null): string {
  if (editor) return editorThemeName(editor);
  return dark ? "dark-plus" : "light-plus";
}

function cacheKey(lang: string, theme: string, code: string): string {
  return `${theme}:${lang}:${code}`;
}

function putCache(key: string, value: HighlightLine[]) {
  if (tokenCache.has(key)) tokenCache.delete(key);
  tokenCache.set(key, value);
  if (tokenCache.size > MAX_CACHE_ENTRIES) {
    const oldest = tokenCache.keys().next().value;
    if (oldest !== undefined) tokenCache.delete(oldest);
  }
}

async function getHighlighter(): Promise<HighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [darkPlus, lightPlus],
      langs: [],
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

async function ensureLang(hl: HighlighterCore, lang: BundledLangKey): Promise<boolean> {
  if (loadedLangs.has(lang)) return true;
  const inflight = loadingLangs.get(lang);
  if (inflight) return inflight;
  const p = (async () => {
    try {
      await hl.loadLanguage(bundledLanguages[lang]);
      loadedLangs.add(lang);
      return true;
    } catch {
      return false;
    } finally {
      loadingLangs.delete(lang);
    }
  })();
  loadingLangs.set(lang, p);
  return p;
}

/** Synchronous cache lookup so previously highlighted blocks render without flicker. */
export function getCachedHighlight(
  code: string,
  lang: string,
  dark: boolean,
  editor?: ExtensionEditorTheme | null
): HighlightLine[] | null {
  const resolved = resolveLang(lang);
  if (!resolved || !code || code.length > MAX_CODE_CHARS) return null;
  return tokenCache.get(cacheKey(resolved, themeName(dark, editor), code)) ?? null;
}

/** Asynchronously highlights code with Shiki; returns null on unsupported languages or failure. */
export async function highlightCode(
  code: string,
  lang: string,
  dark: boolean,
  editor?: ExtensionEditorTheme | null
): Promise<HighlightLine[] | null> {
  const resolved = resolveLang(lang);
  if (!resolved || !code || code.length > MAX_CODE_CHARS) return null;
  const theme = themeName(dark, editor);
  const key = cacheKey(resolved, theme, code);
  const hit = tokenCache.get(key);
  if (hit) return hit;

  try {
    const hl = await getHighlighter();
    const ok = await ensureLang(hl, resolved);
    if (!ok) return null;
    if (editor && !hl.getLoadedThemes().includes(theme)) {
      hl.loadThemeSync(toShikiTheme(editor, dark) as unknown as ThemeRegistration);
    }
    const lines = hl.codeToTokensBase(code, { lang: resolved, theme });
    const mapped: HighlightLine[] = lines.map((line) =>
      line.map((t) => ({
        content: t.content,
        color: t.color,
        fontStyle: t.fontStyle,
      }))
    );
    putCache(key, mapped);
    return mapped;
  } catch {
    return null;
  }
}
