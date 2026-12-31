import type { DiffLine, DiffLineKind } from "./parseDiff.ts";

// Which words changed on a line that was edited rather than replaced, and the
// marks for them in its coloured HTML. Everything here runs on the UI thread
// while a diff opens, so each pass gives up early on what is too big to help.

export type TextRange = readonly [start: number, end: number];

const MAX_CELLS = 20_000;
const MAX_LINE_CHARS = 800;
/** Pairs looked at in one file. */
const MAX_PAIRS = 80;
/** Lines sharing less than this were replaced: marking nearly all of one says nothing. */
const MIN_SHARED = 0.25;
/** Uneven runs are only paired line by line while they are this short. */
const MAX_UNEVEN_RUN = 6;

type Token = { text: string; start: number; end: number };

function tokenize(line: string): Token[] {
  return [...line.matchAll(/[\p{L}\p{N}_$]+|\s+|[^\p{L}\p{N}_$\s]/gu)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length,
  }));
}

/** Tokens as ranges, touching ones as one. */
function toRanges(tokens: readonly Token[]): TextRange[] {
  const out: [number, number][] = [];
  for (const { start, end } of tokens) {
    const last = out[out.length - 1];
    if (last && last[1] === start) last[1] = end;
    else out.push([start, end]);
  }
  return out;
}

/** The changed characters of a removed line and the one that took its place, or null when marks wouldn't help. */
export function changedWords(before: string, after: string): { before: TextRange[]; after: TextRange[] } | null {
  if (before === after || before.length + after.length > MAX_LINE_CHARS) return null;
  const a = tokenize(before);
  const b = tokenize(after);
  let head = 0;
  while (head < a.length && head < b.length && a[head].text === b[head].text) head++;
  let tail = 0;
  while (
    tail < a.length - head &&
    tail < b.length - head &&
    a[a.length - 1 - tail].text === b[b.length - 1 - tail].text
  ) {
    tail++;
  }
  const oldMid = a.slice(head, a.length - tail);
  const newMid = b.slice(head, b.length - tail);
  const m = oldMid.length;
  const n = newMid.length;
  if (m * n > MAX_CELLS) return null;

  // The longest run of tokens both have, by the usual table.
  const cols = n + 1;
  const table = new Uint16Array((m + 1) * cols);
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      table[i * cols + j] =
        oldMid[i].text === newMid[j].text
          ? table[(i + 1) * cols + j + 1] + 1
          : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
    }
  }
  const removed: Token[] = [];
  const added: Token[] = [];
  let i = 0;
  let j = 0;
  while (i < m || j < n) {
    if (i < m && j < n && oldMid[i].text === newMid[j].text) {
      i++;
      j++;
    } else if (j >= n || (i < m && table[(i + 1) * cols + j] >= table[i * cols + j + 1])) {
      removed.push(oldMid[i++]);
    } else {
      added.push(newMid[j++]);
    }
  }

  const shared = before.length - removed.reduce((sum, t) => sum + t.text.length, 0);
  if (shared / Math.max(before.length, after.length) < MIN_SHARED) return null;
  return { before: toRanges(removed), after: toRanges(added) };
}

/** The changed words of a diff's rows, by row: each removed line against the added one that replaced it. */
export function changedWordsByRow(rows: readonly { kind: DiffLineKind; text: string }[]): Map<number, TextRange[]> {
  const out = new Map<number, TextRange[]>();
  let pairs = 0;
  let i = 0;
  while (i < rows.length && pairs < MAX_PAIRS) {
    if (rows[i].kind !== "del") {
      i++;
      continue;
    }
    const del = i;
    while (i < rows.length && rows[i].kind === "del") i++;
    const add = i;
    while (i < rows.length && rows[i].kind === "add") i++;
    const removed = add - del;
    const added = i - add;
    const even = removed === added || Math.max(removed, added) <= MAX_UNEVEN_RUN;
    const count = even ? Math.min(removed, added) : 0;
    for (let k = 0; k < count && pairs < MAX_PAIRS; k++, pairs++) {
      const words = changedWords(rows[del + k].text, rows[add + k].text);
      if (words?.before.length) out.set(del + k, words.before);
      if (words?.after.length) out.set(add + k, words.after);
    }
  }
  return out;
}

/**
 * Wraps ranges of a line's text in marks inside its escaped, coloured HTML.
 * A mark closes before a tag and opens again after it, so tags stay balanced.
 */
export function markRanges(html: string, ranges: readonly TextRange[], className: string): string {
  if (ranges.length === 0) return html;
  const open = `<mark class="${className}">`;
  let out = "";
  let at = 0;
  let next = 0;
  let marked = false;
  const mark = (on: boolean) => {
    if (on !== marked) out += on ? open : "</mark>";
    marked = on;
  };
  // A tag, one escaped character, or one character.
  for (const [piece] of html.matchAll(/<[^>]*>|&[a-z\d#]{1,8};|[\s\S]/gi)) {
    if (piece.length > 1 && piece[0] === "<") {
      mark(false);
    } else {
      while (next < ranges.length && ranges[next][1] <= at) next++;
      mark(next < ranges.length && at >= ranges[next][0]);
      at++;
    }
    out += piece;
  }
  mark(false);
  return out;
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** `html` (rows' coloured text, by row) with the changed words of each row marked. A row not coloured is escaped here. */
export function markWords(
  lines: readonly DiffLine[],
  words: ReadonlyMap<number, readonly TextRange[]>,
  html: Map<number, string>
): Map<number, string> {
  for (const [row, ranges] of words) {
    const className = lines[row].kind === "del" ? "diff-word-del" : "diff-word-add";
    html.set(row, markRanges(html.get(row) ?? escapeHtml(lines[row].text), ranges, className));
  }
  return html;
}
