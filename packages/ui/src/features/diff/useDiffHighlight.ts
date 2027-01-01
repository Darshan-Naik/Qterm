import { useEffect, useState } from "react";
import { useActiveEditorTheme, useActiveExtensionThemeKey } from "@/features/extensions/themes";
import { editorThemeName } from "@/lib/monaco/vscodeTheme";
import { languageOf } from "@/features/files/fileKinds";
import { useUI } from "@/store/ui";
import { MAX_HIGHLIGHT_CHARS, diffChars, diffSides, mergeSides, splitColorized } from "./diffHighlight";
import type { DiffLine } from "./parseDiff";
import { changedWordsByRow, markWords } from "./wordDiff";

// Monaco loads only when a diff first needs colouring.
const loadMonaco = () => import("@/lib/monaco/setup");

async function colorize(lines: string[], language: string): Promise<string[] | null> {
  if (lines.length === 0) return [];
  const { monaco } = await loadMonaco();
  const source = lines.map((line) => line.replace(/\r/g, "")).join("\n");
  const html = await monaco.editor.colorize(source, language, { tabSize: 4 });
  return splitColorized(html, lines.length);
}

// Colouring runs on the UI thread, one file at a time with a breath between,
// so opening a large review doesn't colour every file at once and freeze
// the window.
let queue: Promise<unknown> = Promise.resolve();
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
function queued<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(breathe).then(job);
  queue = run.catch(() => undefined);
  return run;
}

// What a diff's rows were coloured as, for as long as those rows live, by
// theme (the colours are the theme's): a file folded and opened again, or
// shown twice, is coloured once.
const done = new WeakMap<readonly DiffLine[], Map<string, Map<number, string>>>();

/** The colours a theme gives diff rows, by its own name for them. */
export function useDiffTheme(): string {
  const appTheme = useUI((s) => s.theme);
  const extKey = useActiveExtensionThemeKey();
  // A reload can change a theme's editor colours under the same key.
  const editor = useActiveEditorTheme();
  return `${appTheme}|${extKey ?? ""}|${editor ? editorThemeName(editor) : ""}`;
}

/** Rows already coloured in this theme. */
export function coloursOf(lines: readonly DiffLine[], theme: string): Map<number, string> | undefined {
  return done.get(lines)?.get(theme);
}

/**
 * Colours one file's diff rows in the app's current theme, marks the words that
 * changed in them, and remembers both.
 * Null when it isn't worth it, or `wanted` turned false while it waited its turn.
 */
export function colourRows(
  path: string,
  lines: readonly DiffLine[],
  theme: string,
  wanted: () => boolean
): Promise<Map<number, string> | null> {
  const language = languageOf(path);
  if (lines.length === 0 || diffChars(lines) > MAX_HIGHLIGHT_CHARS) return Promise.resolve(null);
  const { oldSide, newSide } = diffSides(lines);
  return queued(async () => {
    const ready = coloursOf(lines, theme);
    if (ready || !wanted()) return ready ?? null;
    const words = changedWordsByRow(lines);
    // Prose has no syntax, only words that changed.
    if (language === "plaintext") return keep(lines, theme, markWords(lines, words, new Map()));
    // Token colours come from the editor theme, which is global: make sure
    // it is the app's even if no editor has been opened yet.
    const { syncMonacoTheme } = await loadMonaco();
    syncMonacoTheme();
    const oldRows = await colorize(oldSide.map((i) => lines[i].text), language);
    const newRows = await colorize(newSide.map((i) => lines[i].text), language);
    const html = oldRows && newRows ? mergeSides(lines, oldSide, newSide, oldRows, newRows) : new Map<number, string>();
    return keep(lines, theme, markWords(lines, words, html));
  });
}

function keep(lines: readonly DiffLine[], theme: string, html: Map<number, string>): Map<number, string> {
  const byTheme = done.get(lines) ?? new Map<string, Map<number, string>>();
  byTheme.set(theme, html);
  done.set(lines, byTheme);
  return html;
}

type Highlight = { lines: readonly DiffLine[]; theme: string; html: Map<number, string> };

/**
 * Syntax colours for one file's diff rows, by row index. Null until ready,
 * or when the file isn't worth colouring; rows show as plain text meanwhile.
 */
export function useDiffHighlight(
  path: string,
  lines: readonly DiffLine[],
  opts: { enabled: boolean; binary?: boolean }
): Map<number, string> | null {
  const theme = useDiffTheme();
  const [highlight, setHighlight] = useState<Highlight | null>(null);
  const { enabled, binary } = opts;

  useEffect(() => {
    if (!enabled || binary || lines.length === 0) return;
    const ready = coloursOf(lines, theme);
    if (ready) {
      setHighlight({ lines, theme, html: ready });
      return;
    }
    // Folded, scrolled past or replaced while it waited its turn.
    let alive = true;
    void colourRows(path, lines, theme, () => alive)
      .then((html) => {
        if (html && alive) setHighlight({ lines, theme, html });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [enabled, binary, path, lines, theme]);

  // Colours from an earlier diff or theme would land on the wrong rows.
  return highlight && highlight.lines === lines && highlight.theme === theme ? highlight.html : null;
}
