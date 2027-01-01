import type { DiffLine, DiffLineKind } from "./parseDiff.ts";

// How a diff's rows look and how wide they are, for the unified rows, the two
// sides of a split and the chat's.

export const ROW_TONE: Record<DiffLineKind, string> = {
  context: "",
  add: "diff-row-add",
  del: "diff-row-del",
  hunk: "bg-muted/40 text-muted-foreground",
};

export const ROW_SIGN: Record<DiffLineKind, string> = { context: " ", add: "+", del: "-", hunk: " " };

export const SIGN_TONE: Record<DiffLineKind, string> = {
  context: "",
  add: "text-status-success",
  del: "text-status-error",
  hunk: "",
};

/** The row itself, and its code: sideways past the edge, or wrapped between words. */
export const ROW_CLASS = "group/line relative flex w-full font-mono text-xs leading-[1.55]";
export const codeClass = (wrap: boolean) =>
  wrap ? "diff-code min-w-0 flex-1 whitespace-pre-wrap break-words pr-3 [tab-size:4]" : "diff-code flex-1 whitespace-pre pr-3 [tab-size:4]";

/** A row's height unwrapped: 12px at the line height above. */
export const ROW_HEIGHT = 18.6;

const TAB = 4;
/** Past this the exact width no longer matters: nobody scrolls there. */
const MAX_COLUMNS = 5_000;
const widths = new WeakMap<readonly DiffLine[], number>();

// Twice the width of a Latin letter in a monospaced font.
const isWide = (code: number) => code >= 0x1100 && (code <= 0x115f || (code >= 0x2e80 && code <= 0xffe6));

function columnsOf(text: string): number {
  let columns = 0;
  for (let i = 0; i < text.length && columns < MAX_COLUMNS; i++) {
    const code = text.charCodeAt(i);
    if (code === 9) columns += TAB - (columns % TAB);
    else columns += isWide(code) ? 2 : 1;
  }
  return columns;
}

/** The longest line in characters. Known up front, so a list that draws only what is in view keeps its width. */
export function longestLine(lines: readonly DiffLine[]): number {
  let longest = widths.get(lines);
  if (longest === undefined) {
    longest = 0;
    for (const line of lines) if (line.text.length * 2 > longest) longest = Math.max(longest, columnsOf(line.text));
    widths.set(lines, longest);
  }
  return longest;
}
