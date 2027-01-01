import type { DiffLine } from "../diff/parseDiff";

// The review gets each file with whole-file context. Only changed rows and a
// few around them are shown; every other run of unchanged rows folds into an
// "N unmodified lines" bar that opens in place.

/** Unchanged rows kept on each side of a change. */
export const FOLD_CONTEXT = 3;
/** A gap this small isn't worth a bar; the bar would be about as tall. */
const MIN_FOLD = 4;

export type RowBlock =
  | { kind: "rows"; from: number; to: number }
  // id is the first folded row's index: stable while the diff is, so an
  // opened run stays open across refreshes.
  | { kind: "fold"; id: number; from: number; to: number };

/** keep: rows that stay in sight wherever they are, such as ones with a note. */
export function foldRows(
  lines: readonly DiffLine[],
  unfolded: ReadonlySet<number>,
  keep: ReadonlySet<number> = new Set(),
): RowBlock[] {
  const visible = lines.map((_, index) => keep.has(index));
  lines.forEach((line, index) => {
    // A hunk header only appears in the short-context fallback, where it
    // marks a real gap, so it stays.
    if (line.kind === "context") return;
    const end = Math.min(lines.length - 1, index + FOLD_CONTEXT);
    for (let i = Math.max(0, index - FOLD_CONTEXT); i <= end; i++) visible[i] = true;
  });

  const blocks: RowBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    let end = index;
    while (end + 1 < lines.length && visible[end + 1] === visible[index]) end++;
    if (visible[index] || end - index + 1 < MIN_FOLD || unfolded.has(index)) {
      const last = blocks[blocks.length - 1];
      if (last?.kind === "rows" && last.to === index - 1) last.to = end;
      else blocks.push({ kind: "rows", from: index, to: end });
    } else {
      blocks.push({ kind: "fold", id: index, from: index, to: end });
    }
    index = end + 1;
  }
  return blocks;
}
