// TextMate tokenization for Monaco via Shiki grammars.
//
// Monaco's built-in Monarch tokenizers collapse functions, parameters, and
// properties into generic identifiers. TextMate grammars distinguish them and
// resolve scope stacks per theme; each token is named after its resolved hex
// colour (`tm.<hex>.<style>`) so switching themes re-tokenizes open models.
import * as monaco from "monaco-editor";
import { createHighlighterCore, type HighlighterCore, type ThemeRegistration } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { bundledLanguages } from "shiki/langs";
import { EncodedTokenMetadata, INITIAL, type StateStack } from "shiki/textmate";
import darkPlus from "shiki/themes/dark-plus.mjs";
import lightPlus from "shiki/themes/light-plus.mjs";
import githubDarkDefault from "shiki/themes/github-dark-default.mjs";
import { normalizeColor, type ShikiThemeInput } from "./vscodeTheme";

// The built-ins plus any an extension theme brought (registerTokenTheme).
const tokenThemes = new Map<string, ThemeRegistration>([
  ["dark-plus", darkPlus],
  ["light-plus", lightPlus],
  ["github-dark-default", githubDarkDefault],
]);

/** A built-in token theme, or the name of one an extension theme registered. */
export type TokenThemeName = string;

// Monaco language id -> Shiki grammar. Monaco shares one id for .ts/.tsx and
// .js/.jsx, so those map to the JSX-aware grammars.
const GRAMMARS: Record<string, string> = {
  typescript: "tsx",
  javascript: "jsx",
  json: "jsonc",
  markdown: "markdown",
  mdx: "mdx",
  html: "html",
  css: "css",
  scss: "scss",
  less: "less",
  yaml: "yaml",
  ini: "ini",
  shell: "shellscript",
  python: "python",
  ruby: "ruby",
  go: "go",
  rust: "rust",
  java: "java",
  kotlin: "kotlin",
  swift: "swift",
  c: "c",
  cpp: "cpp",
  csharp: "csharp",
  php: "php",
  sql: "sql",
  xml: "xml",
  dockerfile: "docker",
  graphql: "graphql",
  lua: "lua",
  perl: "perl",
  r: "r",
  powershell: "powershell",
  dart: "dart",
  scala: "scala",
  elixir: "elixir",
  clojure: "clojure",
  "objective-c": "objective-c",
  hcl: "hcl",
  protobuf: "proto",
  bat: "bat",
  fsharp: "fsharp",
  julia: "julia",
  pascal: "pascal",
  tcl: "tcl",
  vb: "vb",
  sol: "solidity",
  wgsl: "wgsl",
  twig: "twig",
  pug: "pug",
  handlebars: "handlebars",
  razor: "razor",
  apex: "apex",
  abap: "abap",
  liquid: "liquid",
  bicep: "bicep",
  cypher: "cypher",
  sparql: "sparql",
  typespec: "typespec",
  coffeescript: "coffee",
  restructuredtext: "rst",
};

const MAX_LINE_LENGTH = 20_000;
const LINE_TIME_LIMIT_MS = 500;

const STYLE_NAMES: [number, string][] = [
  [1, "italic"],
  [2, "bold"],
  [4, "underline"],
  [8, "strikethrough"],
];

function styleString(bits: number): string {
  return STYLE_NAMES.filter(([bit]) => bits & bit)
    .map(([, name]) => name)
    .join(" ");
}

function styleRules(token: string, foreground?: string): monaco.editor.ITokenThemeRule[] {
  const rules: monaco.editor.ITokenThemeRule[] = [];
  for (let bits = 1; bits < 16; bits += 1) {
    rules.push({ token: `${token}.${bits}`, foreground, fontStyle: styleString(bits) });
  }
  return rules;
}

/** Monaco rules that colour a token theme's `tm.*` tokens. */
export function tokenRulesFor(name: TokenThemeName): monaco.editor.ITokenThemeRule[] {
  const theme = tokenThemes.get(name);
  if (!theme) return styleRules("tm.fg");
  const colors = new Set<string>();
  const entries =
    (theme as { tokenColors?: Array<{ settings?: { foreground?: string | string[] } }>; settings?: Array<{ settings?: { foreground?: string | string[] } }> }).tokenColors ??
    (theme as { settings?: Array<{ settings?: { foreground?: string | string[] } }> }).settings ??
    [];
  for (const entry of entries) {
    const foreground = entry.settings?.foreground;
    const color = normalizeColor(Array.isArray(foreground) ? foreground[0] : foreground);
    if (color) colors.add(color);
  }
  const rules = styleRules("tm.fg");
  for (const color of colors) {
    rules.push({ token: `tm.${color}`, foreground: color }, ...styleRules(`tm.${color}`, color));
  }
  return rules;
}

let highlighter: HighlighterCore | null = null;
let activeTheme: TokenThemeName = "dark-plus";
let colorMap: (string | null)[] = [];
const DEFAULT_FOREGROUND_ID = 1;

function applyTheme(): void {
  if (!highlighter) return;
  colorMap = highlighter.setTheme(activeTheme).colorMap.map((color) => normalizeColor(color));
}

// Keep comment/string/regex suffix so Monaco bracket matching & auto-closing stay accurate.
const KIND_SUFFIX = ["", ".comment", ".string", ".regex"];

function providerFor(grammar: string): monaco.languages.TokensProvider {
  return {
    getInitialState: () => INITIAL as unknown as monaco.languages.IState,
    tokenize(line, state) {
      if (!highlighter || line.length >= MAX_LINE_LENGTH) {
        return { endState: state, tokens: [{ startIndex: 0, scopes: "" }] };
      }
      const result = highlighter
        .getLanguage(grammar)
        .tokenizeLine2(line, state as unknown as StateStack, LINE_TIME_LIMIT_MS);
      const tokens: monaco.languages.IToken[] = [];
      for (let i = 0; i < result.tokens.length; i += 2) {
        const metadata = result.tokens[i + 1];
        const colorId = EncodedTokenMetadata.getForeground(metadata);
        const color = colorId === DEFAULT_FOREGROUND_ID ? null : colorMap[colorId];
        const style = Math.max(0, EncodedTokenMetadata.getFontStyle(metadata));
        const kind = KIND_SUFFIX[EncodedTokenMetadata.getTokenType(metadata)] ?? "";
        tokens.push({ startIndex: result.tokens[i], scopes: `tm.${color ?? "fg"}.${style}${kind}` });
      }
      return { endState: result.ruleStack as unknown as monaco.languages.IState, tokens };
    },
  };
}

const activeProviders = new Map<string, monaco.languages.TokensProvider>();
let starting: Promise<HighlighterCore> | null = null;
let installed = false;

function start(): Promise<HighlighterCore> {
  starting ??= createHighlighterCore({
    themes: [...tokenThemes.values()],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  }).then((core) => {
    highlighter = core;
    // Any registered while it was starting.
    const loaded = new Set(core.getLoadedThemes());
    for (const [name, theme] of tokenThemes) if (!loaded.has(name)) core.loadThemeSync(theme);
    applyTheme();
    return core;
  });
  return starting;
}

const loaders = bundledLanguages as Record<
  string,
  (typeof bundledLanguages)[keyof typeof bundledLanguages]
>;

/** Swap Monaco's built-in tokenizers for TextMate grammars, loaded lazily per language. */
export function installTextMateTokenizers(): void {
  if (installed) return;
  installed = true;
  const known = new Set(monaco.languages.getLanguages().map((language) => language.id));
  for (const [languageId, grammar] of Object.entries(GRAMMARS)) {
    const loader = loaders[grammar];
    if (!known.has(languageId) || !loader) continue;
    monaco.languages.registerTokensProviderFactory(languageId, {
      create: async () => {
        try {
          const core = await start();
          await core.loadLanguage(loader);
          const provider = providerFor(grammar);
          activeProviders.set(languageId, provider);
          return provider;
        } catch (error) {
          console.warn(`[monaco] no TextMate grammar for ${languageId}`, error);
          return null;
        }
      },
    });
  }
}

/** An extension theme's token colours, under the name its Monaco theme uses. */
export function registerTokenTheme(theme: ShikiThemeInput): void {
  if (tokenThemes.has(theme.name)) return;
  const registration = theme as unknown as ThemeRegistration;
  tokenThemes.set(theme.name, registration);
  highlighter?.loadThemeSync(registration);
}

export function setTokenTheme(name: TokenThemeName): void {
  if (name === activeTheme || !tokenThemes.has(name)) return;
  activeTheme = name;
  applyTheme();
  for (const [languageId, provider] of activeProviders) {
    monaco.languages.setTokensProvider(languageId, provider);
  }
}

/** Starts the TextMate highlighter ahead of the first open file. */
export async function warmTextMate(): Promise<void> {
  await start();
}
