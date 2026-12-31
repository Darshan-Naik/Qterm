// Monaco runs from the bundle: workers are served locally and the React
// wrapper's loader is pointed at this copy. Left alone, the loader fetches an
// older Monaco from a CDN, so the editor breaks offline and mismatches the
// version the editor code is written against.
//
// Import-time side effect; the editor and diff views import it, and both are
// lazy, so none of Monaco loads until a file or diff is first opened.
import { useEffect, useState } from "react";
import { loader } from "@monaco-editor/react";
import * as monaco from "monaco-editor";
import { json, typescript } from "monaco-editor";
import editorWorker from "monaco-editor/editor/editor.worker?worker";
import jsonWorker from "monaco-editor/language/json/json.worker?worker";
import cssWorker from "monaco-editor/language/css/css.worker?worker";
import htmlWorker from "monaco-editor/language/html/html.worker?worker";
import tsWorker from "monaco-editor/language/typescript/ts.worker?worker";
import {
  getActiveExtensionTheme,
  getActiveExtensionThemeKey,
  subscribeExtensionTheme,
  useActiveExtensionThemeKey,
} from "@/features/extensions/themes";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";
import { uiStore } from "@/store/store";
import { isDarkTheme } from "@/store/theme";
import type { ThemeMode } from "@/store/types";
import { useUI } from "@/store/ui";
import {
  installTextMateTokenizers,
  registerTokenTheme,
  setTokenTheme,
  tokenRulesFor,
  type TokenThemeName,
} from "./textmate";
import { editorColors, monarchRules, toShikiTheme } from "./vscodeTheme";

(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
  getWorker(_workerId: string, label: string) {
    if (label === "json") return new jsonWorker();
    if (label === "css" || label === "scss" || label === "less") return new cssWorker();
    if (label === "html" || label === "handlebars" || label === "razor") return new htmlWorker();
    if (label === "typescript" || label === "javascript") return new tsWorker();
    return new editorWorker();
  },
};

loader.config({ monaco });

// The TS worker only sees the open buffer (no tsconfig or node_modules), so
// semantic checks would flag every import. Keep syntax checks and modern JSX defaults.
const diagnostics = {
  noSemanticValidation: true,
  noSyntaxValidation: false,
  noSuggestionDiagnostics: true,
};
typescript.typescriptDefaults.setDiagnosticsOptions(diagnostics);
typescript.javascriptDefaults.setDiagnosticsOptions(diagnostics);

const compilerOptions: typescript.CompilerOptions = {
  target: typescript.ScriptTarget.ESNext,
  module: typescript.ModuleKind.ESNext,
  moduleResolution: typescript.ModuleResolutionKind.NodeJs,
  jsx: typescript.JsxEmit.ReactJSX,
  allowJs: true,
  allowNonTsExtensions: true,
  esModuleInterop: true,
  isolatedModules: true,
  resolveJsonModule: true,
};
typescript.typescriptDefaults.setCompilerOptions(compilerOptions);
typescript.javascriptDefaults.setCompilerOptions(compilerOptions);

// Definitions and references come from features/files/navigation, which sees the
// whole project; this service would answer beside it from the one buffer.
for (const defaults of [typescript.typescriptDefaults, typescript.javascriptDefaults]) {
  defaults.setModeConfiguration({ ...defaults.modeConfiguration, definitions: false, references: false });
}

// JSON's worker installs its own tokenizer that would race TextMate — disable it.
json.jsonDefaults.setModeConfiguration({
  ...json.jsonDefaults.modeConfiguration,
  tokens: false,
});
json.jsonDefaults.setDiagnosticsOptions({
  validate: true,
  allowComments: true,
  trailingCommas: "ignore",
});

// ── Theme synchronization ───────────────────────────────────────────────────
// Monaco's defineTheme accepts only #rgb/#rrggbb/#rrggbbaa strings, whereas the
// app's CSS tokens include oklch(...) values and extension overrides. Resolve
// computed tokens to hex via a tiny 2D canvas so editor backgrounds, gutters,
// borders, and selections always blend cleanly into the active chrome.

let colorCanvasCtx: CanvasRenderingContext2D | null | undefined;

function toHex(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  if (/^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const h = trimmed.slice(1).toLowerCase();
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
  }
  if (typeof document === "undefined") return fallback;
  if (colorCanvasCtx === undefined) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    colorCanvasCtx = canvas.getContext("2d", { willReadFrequently: true });
  }
  const ctx = colorCanvasCtx;
  if (!ctx) return fallback;
  try {
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = "#000000";
    ctx.fillStyle = trimmed;
    ctx.fillRect(0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const hex = (n: number) => n.toString(16).padStart(2, "0");
    return `#${hex(data[0])}${hex(data[1])}${hex(data[2])}`;
  } catch {
    return fallback;
  }
}

function cssHex(varName: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
  return toHex(val, fallback);
}

function withAlpha(hex: string, alphaHex: string): string {
  const base = hex.length === 9 ? hex.slice(0, 7) : hex;
  return `${base}${alphaHex}`;
}

function isDarkHex(hex: string): boolean {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  if (clean.length < 6) return true;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
}

const GITHUB_DARK_MONARCH_RULES: monaco.editor.ITokenThemeRule[] = [
  { token: "", foreground: "e6edf3" },
  { token: "comment", foreground: "8b949e" },
  { token: "keyword", foreground: "ff7b72" },
  { token: "string", foreground: "a5d6ff" },
  { token: "string.key.json", foreground: "7ee787" },
  { token: "string.escape", foreground: "7ee787" },
  { token: "regexp", foreground: "a5d6ff" },
  { token: "number", foreground: "79c0ff" },
  { token: "constant", foreground: "79c0ff" },
  { token: "type", foreground: "ffa657" },
  { token: "tag", foreground: "7ee787" },
  { token: "metatag", foreground: "7ee787" },
  { token: "attribute.name", foreground: "79c0ff" },
  { token: "attribute.value", foreground: "a5d6ff" },
  { token: "annotation", foreground: "d2a8ff" },
  { token: "delimiter", foreground: "e6edf3" },
  { token: "invalid", foreground: "ffa198" },
];

function resolveTokenTheme(dark: boolean): TokenThemeName {
  const ext = getActiveExtensionTheme();
  // An extension theme's own editor colours, registered on the way.
  if (ext?.editorTheme) {
    const theme = toShikiTheme(ext.editorTheme, dark);
    registerTokenTheme(theme);
    return theme.name;
  }
  if (!dark) return "light-plus";
  if (ext && /github/i.test(`${ext.id} ${ext.label}`)) {
    return "github-dark-default";
  }
  return "dark-plus";
}

function buildEditorColors(dark: boolean): monaco.editor.IColors {
  const bg = cssHex("--panel", cssHex("--background", dark ? "#141418" : "#ffffff"));
  const fg = cssHex("--foreground", dark ? "#cfcfcf" : "#1f2328");
  const muted = cssHex("--muted-foreground", dark ? "#8c8c96" : "#5c6370");
  const border = cssHex("--border", dark ? "#2a2a30" : "#e5e7eb");
  const primary = cssHex("--primary", dark ? "#4f8df7" : "#2563eb");
  const widgetBg = cssHex("--popover", bg);

  return {
    "editor.background": bg,
    "editor.foreground": fg,
    "editorLineNumber.foreground": muted,
    "editorLineNumber.activeForeground": fg,
    "editorGutter.background": bg,
    "editor.lineHighlightBackground": withAlpha(muted, dark ? "1f" : "18"),
    "editor.selectionBackground": withAlpha(primary, dark ? "44" : "30"),
    "editor.inactiveSelectionBackground": withAlpha(muted, dark ? "2b" : "22"),
    "editorCursor.foreground": primary,
    "editorWidget.background": widgetBg,
    "editorWidget.border": border,
    "editorIndentGuide.background1": withAlpha(muted, dark ? "26" : "24"),
    "editorIndentGuide.activeBackground1": withAlpha(muted, dark ? "66" : "55"),
    "scrollbarSlider.background": withAlpha(muted, dark ? "38" : "30"),
    "scrollbarSlider.hoverBackground": withAlpha(muted, dark ? "66" : "55"),
    "scrollbarSlider.activeBackground": withAlpha(muted, dark ? "88" : "77"),
    "diffEditor.insertedTextBackground": dark ? "#7bd88f26" : "#16a34a22",
    "diffEditor.removedTextBackground": dark ? "#ff6b6b26" : "#dc262622",
    "diffEditor.insertedLineBackground": dark ? "#7bd88f14" : "#16a34a12",
    "diffEditor.removedLineBackground": dark ? "#ff6b6b14" : "#dc262612",
  };
}

export function monacoThemeFor(theme: ThemeMode, extThemeKey = getActiveExtensionThemeKey()): string {
  if (extThemeKey) return "qterm-ext";
  if (theme === "modern-dark" || theme === "high-contrast") return `qterm-${theme}`;
  return isDarkTheme(theme) ? "qterm-dark" : "qterm-light";
}

function isEffectiveDark(theme: ThemeMode): boolean {
  const ext = getActiveExtensionTheme();
  if (ext) {
    if (ext.base === "light") return false;
    if (ext.base === "dark") return true;
    const bg = cssHex("--panel", cssHex("--background", "#141418"));
    return isDarkHex(bg);
  }
  if (typeof document !== "undefined") return isRootDark();
  return isDarkTheme(theme);
}

let lastAppliedSig = "";

/** Re-define and apply the Monaco theme + TextMate palette for the current app theme. */
export function syncMonacoTheme(force = false): string {
  const theme = uiStore.get().theme;
  const extKey = getActiveExtensionThemeKey();
  const dark = isEffectiveDark(theme);
  const name = monacoThemeFor(theme, extKey);
  const tokenTheme = resolveTokenTheme(dark);
  const editor = getActiveExtensionTheme()?.editorTheme ?? null;
  // Whatever editor colour the theme leaves out comes from the app's tokens.
  const colors = editor ? editorColors(buildEditorColors(dark), editor) : buildEditorColors(dark);
  const sig = `${name}|${dark ? "1" : "0"}|${tokenTheme}|${colors["editor.background"]}|${colors["editor.foreground"]}|${colors["editorCursor.foreground"]}`;
  if (!force && sig === lastAppliedSig) return name;
  lastAppliedSig = sig;

  const rules = editor
    ? [...monarchRules(editor, colors["editor.foreground"]), ...tokenRulesFor(tokenTheme)]
    : tokenTheme === "github-dark-default"
      ? [...GITHUB_DARK_MONARCH_RULES, ...tokenRulesFor(tokenTheme)]
      : tokenRulesFor(tokenTheme);

  monaco.editor.defineTheme(name, {
    base: dark ? "vs-dark" : "vs",
    inherit: true,
    rules,
    colors,
  });
  monaco.editor.setTheme(name);
  setTokenTheme(tokenTheme);
  return name;
}

/** React hook returning the active Monaco theme id, synced on theme & extension changes. */
export function useMonacoTheme(): string {
  const theme = useUI((s) => s.theme);
  const extKey = useActiveExtensionThemeKey();
  const [name, setName] = useState<string>(() => syncMonacoTheme());

  useEffect(() => {
    // Wait one frame after theme state changes so :root classes/vars are painted.
    const next = syncMonacoTheme();
    setName(next);
    const raf = requestAnimationFrame(() => setName(syncMonacoTheme()));
    return () => cancelAnimationFrame(raf);
  }, [theme, extKey]);

  useEffect(() => {
    const offAttrs = subscribeRootAttrs(() => setName(syncMonacoTheme()));
    const offExt = subscribeExtensionTheme(() => setName(syncMonacoTheme()));
    return () => {
      offAttrs();
      offExt();
    };
  }, []);

  return name;
}

installTextMateTokenizers();
syncMonacoTheme();
let prevStoreTheme = uiStore.get().theme;
uiStore.subscribe(() => {
  const next = uiStore.get().theme;
  if (next === prevStoreTheme) return;
  prevStoreTheme = next;
  requestAnimationFrame(() => syncMonacoTheme());
});
subscribeRootAttrs(() => {
  syncMonacoTheme();
});
subscribeExtensionTheme(() => {
  syncMonacoTheme();
});

export { monaco };
