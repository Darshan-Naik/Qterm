import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiffLine } from "./parseDiff.ts";
import { pairRows, segmentRows } from "./splitRows.ts";

const lines: DiffLine[] = [
  { kind: "hunk", oldNo: null, newNo: null, text: "@@ -1,3 +1,4 @@" },
  { kind: "context", oldNo: 1, newNo: 1, text: "const a = 1;" },
  { kind: "del", oldNo: 2, newNo: null, text: "const b = 2;" },
  { kind: "add", oldNo: null, newNo: 2, text: "const b = 20;" },
  { kind: "add", oldNo: null, newNo: 3, text: "const c = 30;" },
  { kind: "context", oldNo: 3, newNo: 4, text: "export { a };" },
  { kind: "del", oldNo: 4, newNo: null, text: "gone" },
];

const rows = pairRows(lines, 0, lines.length - 1);

describe("split rows", () => {
  it("levels removed lines with the ones that replaced them", () => {
    assert.deepEqual(rows, [
      { kind: "hunk", index: 0 },
      { kind: "pair", left: 1, right: 1 },
      { kind: "pair", left: 2, right: 3 },
      { kind: "pair", left: null, right: 4 },
      { kind: "pair", left: 5, right: 5 },
      { kind: "pair", left: 6, right: null },
    ]);
  });

  it("stays one run without notes", () => {
    assert.deepEqual(segmentRows(rows, () => false), [{ rows, under: [] }]);
  });

  it("breaks after a row with a note, naming an unchanged row once", () => {
    assert.deepEqual(segmentRows(rows, (i) => i === 1 || i === 3), [
      { rows: rows.slice(0, 2), under: [1] },
      { rows: [rows[2]], under: [3] },
      { rows: rows.slice(3), under: [] },
    ]);
  });
});
