import { headerTexts } from "../diff/headerTexts.ts";
import type { DiffFile, DiffLine } from "../diff/parseDiff.ts";
import { foldRows, type RowBlock } from "./foldRows.ts";

// Find in a review looks through the diff itself, not the page: only the files
// being read are on the page, and putting hundreds there to search them takes
// longer than reading them.

export type DiffMatch = {
  path: string;
  /** The line's index in the file, or HEADER for the file's own name. */
  row: number;
  /** Which of the matches in that line, from 0. */
  nth: number;
};

export const HEADER = -1;

/** Past this many, stepping through them helps nobody. */
export const MAX_DIFF_MATCHES = 2_000;

const NONE: ReadonlySet<number> = new Set();
const blocksOf = new WeakMap<readonly DiffLine[], RowBlock[]>();

// The rows an open file shows: a run of unmodified lines still folded away is
// no more in the diff here than it is on screen.
function shownBlocks(lines: readonly DiffLine[], unfolded: ReadonlySet<number> = NONE): RowBlock[] {
  if (unfolded.size > 0) return foldRows(lines, unfolded);
  let blocks = blocksOf.get(lines);
  if (!blocks) {
    blocks = foldRows(lines, NONE);
    blocksOf.set(lines, blocks);
  }
  return blocks;
}

/** Where `needle` (lower case) begins in `text`, each time. */
export function occurrences(text: string, needle: string): number[] {
  const found: number[] = [];
  const hay = text.toLowerCase();
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) found.push(at);
  return found;
}

export function searchDiff(
  files: readonly DiffFile[],
  query: string,
  unfolded: Readonly<Record<string, ReadonlySet<number>>>
): DiffMatch[] {
  const matches: DiffMatch[] = [];
  const needle = query.toLowerCase();
  if (!needle) return matches;
  // False once there are enough.
  const add = (path: string, row: number, texts: readonly string[]): boolean => {
    const count = texts.reduce((sum, text) => sum + occurrences(text, needle).length, 0);
    for (let nth = 0; nth < count; nth++) {
      matches.push({ path, row, nth });
      if (matches.length >= MAX_DIFF_MATCHES) return false;
    }
    return true;
  };
  for (const file of files) {
    if (!add(file.path, HEADER, headerTexts(file))) return matches;
    for (const block of shownBlocks(file.lines, unfolded[file.path])) {
      if (block.kind !== "rows") continue;
      for (let row = block.from; row <= block.to; row++) {
        const line = file.lines[row];
        if (line.kind !== "hunk" && !add(file.path, row, [line.text])) return matches;
      }
    }
  }
  return matches;
}
