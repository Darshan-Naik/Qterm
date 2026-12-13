import type { DiffLine } from "../diff/parseDiff.ts";

/** Where a review thread sits: a line on one side of the diff. */
export type Anchored = { line: number; side: "left" | "right"; outdated?: boolean };

/**
 * Places each thread after the diff row it was left on. Threads whose line
 * isn't in the diff any more (outdated, or since changed) go in `unplaced`.
 */
export function placeThreads<T extends Anchored>(
  lines: readonly DiffLine[],
  items: readonly T[]
): { after: Map<number, T[]>; unplaced: T[] } {
  const after = new Map<number, T[]>();
  const unplaced: T[] = [];
  for (const item of items) {
    const index =
      item.line <= 0 || item.outdated
        ? -1
        : lines.findIndex((l) =>
            item.side === "left"
              ? l.kind !== "add" && l.kind !== "hunk" && l.oldNo === item.line
              : l.kind !== "del" && l.kind !== "hunk" && l.newNo === item.line
          );
    if (index < 0) {
      unplaced.push(item);
      continue;
    }
    after.set(index, [...(after.get(index) ?? []), item]);
  }
  return { after, unplaced };
}

/** Where a comment on a row lands: removed lines live in the base (left) file. */
export function anchorOf(line: DiffLine): { line: number; side: "left" | "right" } | null {
  if (line.kind === "hunk") return null;
  if (line.kind === "del") return line.oldNo == null ? null : { line: line.oldNo, side: "left" };
  return line.newNo == null ? null : { line: line.newNo, side: "right" };
}
