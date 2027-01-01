import type { DiffLine } from "../diff/parseDiff";
import type { ReviewNote, ReviewNoteSide } from "./reviewNotes";

/** Which version of the file a row is about: a removed line only exists in the old one. */
export const sideOf = (line: DiffLine): ReviewNoteSide => (line.kind === "del" ? "original" : "modified");

export const lineNumber = (line: DiffLine, side: ReviewNoteSide): number | null =>
  side === "original" ? line.oldNo : line.newNo;

const clean = (text: string) => text.replace(/\r/g, "");

/**
 * The rows a note belongs to now. The agent, or a commit, may have moved its
 * lines since, so it goes by the code it was left on, taking the match nearest
 * the original line, and by line numbers only when it quotes no code or not
 * all of it. Null when that code is gone.
 */
export function locateNote(
  note: Pick<ReviewNote, "line" | "endLine" | "side" | "codeSnippet">,
  rows: readonly DiffLine[],
): { start: number; end: number } | null {
  const { side } = note;
  const last = note.endLine ?? note.line;
  const hidden = side === "original" ? "add" : "del";
  // The version's own rows, in order, by their place among all of them.
  const own: number[] = [];
  rows.forEach((row, i) => {
    if (row.kind !== "hunk" && row.kind !== hidden) own.push(i);
  });

  const quoted = clean(note.codeSnippet ?? "").split("\n");
  if (!note.codeSnippet?.trim() || quoted.length !== last - note.line + 1) {
    const start = own.find((i) => lineNumber(rows[i], side) === note.line);
    const end = own.find((i) => lineNumber(rows[i], side) === last);
    return start === undefined || end === undefined ? null : { start, end };
  }

  let best: { start: number; end: number } | null = null;
  let distance = Infinity;
  for (let i = 0; i + quoted.length <= own.length; i++) {
    if (!quoted.every((text, j) => clean(rows[own[i + j]].text) === text)) continue;
    const away = Math.abs((lineNumber(rows[own[i]], side) ?? 0) - note.line);
    if (away >= distance) continue;
    distance = away;
    best = { start: own[i], end: own[i + quoted.length - 1] };
  }
  return best;
}
