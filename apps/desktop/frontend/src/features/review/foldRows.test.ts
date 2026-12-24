import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { foldRows } from "./foldRows.ts";
import type { DiffLine } from "../diff/parseDiff.ts";

const ctx = (n: number): DiffLine => ({ kind: "context", oldNo: n, newNo: n, text: `line ${n}` });
const add = (n: number): DiffLine => ({ kind: "add", oldNo: null, newNo: n, text: `new ${n}` });

describe("foldRows", () => {
  it("folds long unchanged runs around a change", () => {
    const lines = [...Array.from({ length: 10 }, (_, i) => ctx(i)), add(10), ...Array.from({ length: 10 }, (_, i) => ctx(11 + i))];
    const blocks = foldRows(lines, new Set());
    assert.deepEqual(blocks, [
      { kind: "fold", id: 0, from: 0, to: 6 },
      { kind: "rows", from: 7, to: 13 },
      { kind: "fold", id: 14, from: 14, to: 20 },
    ]);
  });

  it("keeps short gaps and opened folds inline", () => {
    const lines = [ctx(0), ctx(1), ctx(2), ctx(3), add(4), ctx(5)];
    assert.deepEqual(foldRows(lines, new Set()), [{ kind: "rows", from: 0, to: 5 }]);

    const long = [...Array.from({ length: 8 }, (_, i) => ctx(i)), add(8)];
    assert.equal(foldRows(long, new Set())[0].kind, "fold");
    assert.deepEqual(foldRows(long, new Set([0])), [{ kind: "rows", from: 0, to: 8 }]);
  });

  it("keeps noted rows in sight", () => {
    const lines = Array.from({ length: 12 }, (_, i) => ctx(i));
    assert.deepEqual(foldRows(lines, new Set(), new Set([6])), [
      { kind: "fold", id: 0, from: 0, to: 5 },
      { kind: "rows", from: 6, to: 6 },
      { kind: "fold", id: 7, from: 7, to: 11 },
    ]);
  });

  it("an unchanged file folds whole", () => {
    const lines = Array.from({ length: 6 }, (_, i) => ctx(i));
    assert.deepEqual(foldRows(lines, new Set()), [{ kind: "fold", id: 0, from: 0, to: 5 }]);
  });
});
