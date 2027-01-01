import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseDiff } from "../diff/parseDiff.ts";
import { locateNote } from "./locateNote.ts";

const rows = (body: string) =>
  parseDiff(`diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1,4 +1,5 @@\n${body}`)[0].lines;

// hunk, one, -two, +2, three, one
const lines = rows(" one\n-two\n+2\n three\n one\n");

describe("locateNote", () => {
  it("finds its code at the line it was left on", () => {
    assert.deepEqual(locateNote({ line: 2, side: "modified", codeSnippet: "2" }, lines), { start: 3, end: 3 });
    assert.deepEqual(locateNote({ line: 2, side: "original", codeSnippet: "two" }, lines), { start: 2, end: 2 });
  });

  it("follows code that moved, to the nearest match", () => {
    assert.deepEqual(locateNote({ line: 9, side: "modified", codeSnippet: "three" }, lines), { start: 4, end: 4 });
    assert.deepEqual(locateNote({ line: 1, side: "modified", codeSnippet: "one" }, lines), { start: 1, end: 1 });
    assert.deepEqual(locateNote({ line: 6, side: "modified", codeSnippet: "one" }, lines), { start: 5, end: 5 });
  });

  it("spans a range on one side, past the other side's rows", () => {
    assert.deepEqual(
      locateNote({ line: 1, endLine: 3, side: "modified", codeSnippet: "one\n2\nthree" }, lines),
      { start: 1, end: 4 },
    );
  });

  it("says when the code is gone", () => {
    assert.equal(locateNote({ line: 2, side: "modified", codeSnippet: "two" }, lines), null);
  });

  it("goes by line numbers without the whole code", () => {
    assert.deepEqual(locateNote({ line: 3, side: "modified" }, lines), { start: 4, end: 4 });
    assert.deepEqual(locateNote({ line: 1, endLine: 3, side: "modified", codeSnippet: "one" }, lines), { start: 1, end: 4 });
    assert.equal(locateNote({ line: 40, side: "modified" }, lines), null);
  });
});
