import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keptLines, parseConflicts } from "./conflictBlocks.ts";

const text = [
  "a",
  "<<<<<<< HEAD",
  "mine",
  "=======",
  "theirs",
  ">>>>>>> feature",
  "b",
  "<<<<<<< HEAD",
  "x",
  "||||||| base",
  "o",
  "=======",
  "y",
  ">>>>>>> other",
];

describe("conflict blocks", () => {
  it("finds two-way and diff3 blocks", () => {
    assert.deepEqual(parseConflicts(text), [
      { start: 2, base: undefined, separator: 4, end: 6 },
      { start: 8, base: 10, separator: 12, end: 14 },
    ]);
  });

  it("keeps what each choice asks for", () => {
    const [a, b] = parseConflicts(text);
    assert.deepEqual(keptLines(text, a, "current"), ["mine"]);
    assert.deepEqual(keptLines(text, a, "incoming"), ["theirs"]);
    assert.deepEqual(keptLines(text, a, "both"), ["mine", "theirs"]);
    assert.deepEqual(keptLines(text, b, "current"), ["x"]);
    assert.deepEqual(keptLines(text, b, "both"), ["x", "y"]);
  });

  it("ignores broken and look-alike markers", () => {
    assert.deepEqual(parseConflicts(["<<<<<<< a", "x", "<<<<<<<< not", "=======", "y"]), []);
    assert.deepEqual(parseConflicts(["<<<<<<<<", "=======", ">>>>>>>"]), []);
  });
});
