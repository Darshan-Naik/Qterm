import assert from "node:assert/strict";
import { test } from "node:test";
import { lineDiff } from "./lineDiff.ts";

test("only what changed reads as changed", () => {
  assert.deepEqual(lineDiff("a\nb\nc\n", "a\nx\nc\n"), [" a", "-b", "+x", " c"]);
  assert.deepEqual(lineDiff("a\nb\nc\nd", "b\nc\nz\nd"), ["-a", " b", " c", "+z", " d"]);
});

test("a new or emptied file is all one way", () => {
  assert.deepEqual(lineDiff("", "a\n\nb\n"), ["+a", "+", "+b"]);
  assert.deepEqual(lineDiff("a\n", ""), ["-a"]);
  assert.deepEqual(lineDiff("", ""), []);
});
