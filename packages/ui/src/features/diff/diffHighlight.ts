// Syntax colours for diff rows, from the editor's own tokenizer and theme so
// an inline diff reads like the file viewer. Pure pieces live here; the hook
// that runs them is useDiffHighlight.
import type { DiffLine } from "./parseDiff";

/**
 * Past this a file is generated or minified more often than not, and
 * colouring it would cost more than reading it in one colour.
 */
export const MAX_HIGHLIGHT_CHARS = 400_000;

/**
 * A diff holds only fragments of a file, so each side is coloured from its
 * own lines: the old side's (context + removed) and the new side's (context
 * + added). Hunk headers belong to neither.
 */
export function diffSides(lines: readonly DiffLine[]): { oldSide: number[]; newSide: number[] } {
  const oldSide: number[] = [];
  const newSide: number[] = [];
  lines.forEach((line, index) => {
    if (line.kind === "hunk") return;
    if (line.kind !== "add") oldSide.push(index);
    if (line.kind !== "del") newSide.push(index);
  });
  return { oldSide, newSide };
}

export function diffChars(lines: readonly DiffLine[]): number {
  let chars = 0;
  for (const line of lines) chars += line.text.length;
  return chars;
}

// Monaco's colorizer emits only spans and line breaks around escaped text.
// Anything else means the output isn't what this expects; it is dropped
// rather than put into the page.
const UNEXPECTED_TAG = /<(?!\/?span[\s>]|br\s*\/?>|\/?div[\s>])/i;

/**
 * One HTML fragment per source line from colorized output, or null when the
 * result can't be matched back to the lines.
 */
export function splitColorized(html: string, lineCount: number): string[] | null {
  if (UNEXPECTED_TAG.test(html)) return null;
  // Monaco writes spaces as non-breaking ones; real spaces wrap and copy
  // like the plain text they replace.
  const rows = html.replace(/&nbsp;|&#160;|\u00a0/g, " ").split(/<br\s*\/?>/);
  if (rows.length === lineCount + 1 && rows[rows.length - 1].replace(/<[^>]*>/g, "").trim() === "") rows.pop();
  return rows.length === lineCount ? rows : null;
}

/** Old-side colours for removed rows, new-side colours for the rest. */
export function mergeSides(
  lines: readonly DiffLine[],
  oldSide: number[],
  newSide: number[],
  oldRows: string[],
  newRows: string[]
): Map<number, string> {
  const html = new Map<number, string>();
  oldSide.forEach((index, i) => {
    if (lines[index].kind === "del") html.set(index, oldRows[i]);
  });
  newSide.forEach((index, i) => html.set(index, newRows[i]));
  return html;
}
