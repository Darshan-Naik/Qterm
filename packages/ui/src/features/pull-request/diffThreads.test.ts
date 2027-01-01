import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { DiffLine } from "../diff/parseDiff.ts";
import { anchorOf, placeThreads } from "./diffThreads.ts";
import { pickMergeMethod } from "./mergeMethod.ts";

const lines: DiffLine[] = [
  { kind: "hunk", oldNo: null, newNo: null, text: "@@ -1,3 +1,3 @@" },
  { kind: "context", oldNo: 1, newNo: 1, text: "a" },
  { kind: "del", oldNo: 2, newNo: null, text: "b" },
  { kind: "add", oldNo: null, newNo: 2, text: "B" },
  { kind: "context", oldNo: 3, newNo: 3, text: "c" },
];

describe("placeThreads", () => {
  it("places threads on the right side of the diff", () => {
    const { after, unplaced } = placeThreads(lines, [
      { id: "r", line: 2, side: "right" as const },
      { id: "l", line: 2, side: "left" as const },
      { id: "c", line: 3, side: "left" as const },
    ]);
    assert.deepEqual(after.get(3)?.map((t) => t.id), ["r"]);
    assert.deepEqual(after.get(2)?.map((t) => t.id), ["l"]);
    assert.deepEqual(after.get(4)?.map((t) => t.id), ["c"]);
    assert.equal(unplaced.length, 0);
  });

  it("keeps outdated and missing lines apart", () => {
    const { after, unplaced } = placeThreads(lines, [
      { id: "o", line: 1, side: "right" as const, outdated: true },
      { id: "m", line: 40, side: "right" as const },
    ]);
    assert.equal(after.size, 0);
    assert.deepEqual(unplaced.map((t) => t.id), ["o", "m"]);
  });
});

describe("anchorOf", () => {
  it("anchors removed lines on the left and the rest on the right", () => {
    assert.equal(anchorOf(lines[0]), null);
    assert.deepEqual(anchorOf(lines[2]), { line: 2, side: "left" });
    assert.deepEqual(anchorOf(lines[3]), { line: 2, side: "right" });
    assert.deepEqual(anchorOf(lines[4]), { line: 3, side: "right" });
  });
});

describe("pickMergeMethod", () => {
  it("prefers the last method, then the repo default, then the first allowed", () => {
    assert.equal(pickMergeMethod(["squash", "rebase"], "rebase", "SQUASH"), "rebase");
    assert.equal(pickMergeMethod(["squash", "rebase"], "merge", "rebase"), "rebase");
    assert.equal(pickMergeMethod(["merge"], null, ""), "merge");
    assert.equal(pickMergeMethod([], "squash", "squash"), null);
  });
});
