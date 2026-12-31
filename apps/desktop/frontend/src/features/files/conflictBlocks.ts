// Git conflict blocks in a file's lines: <<<<<<< current, an optional
// ||||||| base (diff3), =======, >>>>>>> incoming. Line numbers are 1-based,
// as Monaco counts them. Pure, so it is tested on its own.

export type ConflictBlock = { start: number; base?: number; separator: number; end: number };
export type ConflictChoice = "current" | "incoming" | "both";

const isMarker = (line: string, marker: string) =>
  line.startsWith(marker) && (line.length === marker.length || line[marker.length] === " ");

export function parseConflicts(lines: readonly string[]): ConflictBlock[] {
  const out: ConflictBlock[] = [];
  let open: Partial<ConflictBlock> | null = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const n = i + 1;
    if (isMarker(line, "<<<<<<<")) {
      // A new start before the last block closed: that one was broken.
      open = { start: n };
    } else if (!open) {
      continue;
    } else if (isMarker(line, "|||||||") && open.separator === undefined) {
      open.base = n;
    } else if (line === "=======" && open.separator === undefined) {
      open.separator = n;
    } else if (isMarker(line, ">>>>>>>") && open.separator !== undefined) {
      out.push({ start: open.start!, base: open.base, separator: open.separator, end: n });
      open = null;
    }
  }
  return out;
}

/** The lines a choice keeps from a block. */
export function keptLines(lines: readonly string[], c: ConflictBlock, choice: ConflictChoice): string[] {
  const current = lines.slice(c.start, (c.base ?? c.separator) - 1);
  const incoming = lines.slice(c.separator, c.end - 1);
  if (choice === "current") return current;
  if (choice === "incoming") return incoming;
  return [...current, ...incoming];
}

/** Where a choice's text goes, as Monaco counts: from a line's first column. */
export type ConflictEdit = { startLine: number; endLine: number; endColumn: number; text: string };

/**
 * What accepting a choice changes. What is kept takes the place of the block's
 * own lines and leaves the line break after them alone: an edit that ends at
 * the start of the next line has Monaco drop that break at the end of a file.
 * Only a block that leaves nothing takes its line with it.
 */
export function choiceEdit(lines: readonly string[], c: ConflictBlock, choice: ConflictChoice, eol: string): ConflictEdit {
  const kept = keptLines(lines, c, choice);
  const wholeLine = kept.length === 0 && c.end < lines.length;
  return {
    startLine: c.start,
    endLine: wholeLine ? c.end + 1 : c.end,
    endColumn: wholeLine ? 1 : lines[c.end - 1].length + 1,
    text: kept.join(eol),
  };
}

/** Cheap check so files without conflicts never pay for a scan. */
export const mayHaveConflicts = (text: string) => text.includes("<<<<<<<");
