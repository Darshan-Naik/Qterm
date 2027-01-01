import { it } from "node:test";
import assert from "node:assert/strict";
import { changedSpan } from "./textSpan.ts";

it("finds the one stretch that differs", () => {
  const cases: [string, string][] = [
    ["one two three", "one 2 three"],
    ["", "new"],
    ["gone", ""],
    ["aa", "aaa"],
    ["abab", "ab"],
    ["same start", "same start and more"],
  ];
  for (const [from, to] of cases) {
    const span = changedSpan(from, to)!;
    assert.equal(from.slice(0, span.start) + span.text + from.slice(span.end), to);
  }
  assert.equal(changedSpan("same", "same"), null);
  assert.deepEqual(changedSpan("a\nb\nc", "a\nB\nc"), { start: 2, end: 3, text: "B" });
});
