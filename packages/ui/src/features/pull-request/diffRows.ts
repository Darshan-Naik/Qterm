import type { DiffFile } from "../diff/parseDiff.ts";

/**
 * Every file of a pull request as one list of rows, so a single virtual list
 * can hold them all. `file` and `line` are indexes into the diff.
 */
export type PRDiffRow =
  | { kind: "file"; key: string; file: number }
  /** Threads on lines the diff no longer has. */
  | { kind: "moved"; key: string; file: number }
  | { kind: "note"; key: string; file: number; text: string }
  | { kind: "line"; key: string; file: number; line: number };

export type PRDiffRows = {
  rows: PRDiffRow[];
  /** The row each file starts on, in order. */
  starts: number[];
};

export function buildDiffRows(
  files: readonly DiffFile[],
  isExpanded: (file: DiffFile) => boolean,
  hasMoved: (path: string) => boolean
): PRDiffRows {
  const rows: PRDiffRow[] = [];
  const starts: number[] = [];
  files.forEach((file, index) => {
    starts.push(rows.length);
    rows.push({ kind: "file", key: file.path, file: index });
    if (!isExpanded(file)) return;
    if (hasMoved(file.path)) rows.push({ kind: "moved", key: `${file.path}#moved`, file: index });
    if (file.binary || file.lines.length === 0) {
      const text = file.binary ? "Binary file not shown." : "No content changes.";
      rows.push({ kind: "note", key: `${file.path}#note`, file: index, text });
      return;
    }
    for (let line = 0; line < file.lines.length; line++) {
      rows.push({ kind: "line", key: `${file.path}#${line}`, file: index, line });
    }
  });
  return { rows, starts };
}

/** The file a row belongs to: the last one starting at or before it. -1 with no files. */
export function fileAtRow(starts: readonly number[], row: number): number {
  let low = 0;
  let high = starts.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (starts[mid] <= row) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}
