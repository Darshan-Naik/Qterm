import assert from "node:assert/strict";
import { it } from "node:test";
import { toggled } from "./collapsedSections.ts";

it("folds and unfolds without touching the set it was given", () => {
  const start = new Set(["a"]);
  assert.deepEqual([...toggled(start, "b")], ["a", "b"]);
  assert.deepEqual([...toggled(start, "a")], []);
  assert.deepEqual([...start], ["a"]);
});
