import type { DiffLine } from "./parseDiff.ts";

// A diff side by side: the old version's rows on the left, the new one's on
// the right, a run of removed lines level with the added ones that replaced it.

/** Rows by their index in the diff; null where that side has nothing. */
export type SplitRow = { kind: "hunk"; index: number } | { kind: "pair"; left: number | null; right: number | null };

export function pairRows(lines: readonly DiffLine[], from: number, to: number): SplitRow[] {
  const out: SplitRow[] = [];
  let i = from;
  while (i <= to) {
    const { kind } = lines[i];
    if (kind === "hunk" || kind === "context") {
      out.push(kind === "hunk" ? { kind, index: i } : { kind: "pair", left: i, right: i });
      i++;
      continue;
    }
    const del = i;
    while (i <= to && lines[i].kind === "del") i++;
    const add = i;
    while (i <= to && lines[i].kind === "add") i++;
    for (let k = 0; k < Math.max(add - del, i - add); k++) {
      out.push({ kind: "pair", left: del + k < add ? del + k : null, right: add + k < i ? add + k : null });
    }
  }
  return out;
}

/** The rows of a pair, each once. */
export function rowsOf(row: SplitRow): number[] {
  if (row.kind === "hunk") return [row.index];
  return [...new Set([row.left, row.right])].filter((i): i is number => i !== null);
}

/** `under`: rows with something to show below them, across both sides. */
export type SplitSegment = { rows: SplitRow[]; under: number[] };

/**
 * Pairs in runs that each scroll sideways as one, ending where a note has to
 * lie across both sides.
 */
export function segmentRows(rows: readonly SplitRow[], hasUnder: (index: number) => boolean): SplitSegment[] {
  const out: SplitSegment[] = [];
  let current: SplitRow[] = [];
  for (const row of rows) {
    current.push(row);
    const under = rowsOf(row).filter(hasUnder);
    if (under.length === 0) continue;
    out.push({ rows: current, under });
    current = [];
  }
  if (current.length > 0) out.push({ rows: current, under: [] });
  return out;
}
