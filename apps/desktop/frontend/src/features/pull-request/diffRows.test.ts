import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiffFile } from "../diff/parseDiff.ts";
import { buildDiffRows, fileAtRow } from "./diffRows.ts";

const file = (path: string, lines: number, binary = false): DiffFile => ({
  path,
  status: "modified",
  binary,
  additions: lines,
  deletions: 0,
  lines: Array.from({ length: lines }, (_, i) => ({ kind: "add", oldNo: null, newNo: i + 1, text: `${i}` })),
});

const files = [file("a.ts", 3), file("b.png", 0, true), file("c.ts", 2), file("d.ts", 0)];

describe("buildDiffRows", () => {
  it("puts every open file's lines under its header", () => {
    const { rows, starts } = buildDiffRows(files, () => true, () => false);
    assert.deepEqual(
      rows.map((r) => r.kind),
      ["file", "line", "line", "line", "file", "note", "file", "line", "line", "file", "note"]
    );
    assert.deepEqual(starts, [0, 4, 6, 9]);
    assert.equal(new Set(rows.map((r) => r.key)).size, rows.length);
  });

  it("keeps only the header of a folded file", () => {
    const { rows, starts } = buildDiffRows(files, (f) => f.path === "c.ts", () => true);
    assert.deepEqual(rows.map((r) => r.kind), ["file", "file", "file", "moved", "line", "line", "file"]);
    assert.deepEqual(starts, [0, 1, 2, 6]);
  });
});

describe("fileAtRow", () => {
  it("finds the file a row is in", () => {
    const starts = [0, 4, 6, 9];
    assert.deepEqual([0, 3, 4, 5, 8, 9, 50].map((row) => fileAtRow(starts, row)), [0, 0, 1, 1, 2, 3, 3]);
    assert.equal(fileAtRow([], 0), -1);
  });
});
