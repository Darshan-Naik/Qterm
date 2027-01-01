import assert from "node:assert/strict";
import { test } from "node:test";
import { NO_SELECTION, pruned, ranged, toggled } from "./selectionRules.ts";

const drawn = ["a", "b", "c", "d"];

test("⌘-click adds and takes away, one list at a time", () => {
  const one = toggled(NO_SELECTION, "live", "b");
  assert.deepEqual(toggled(one, "live", "d").ids, ["b", "d"]);
  assert.deepEqual(toggled(one, "live", "b").ids, []);
  assert.deepEqual(toggled(one, "archived", "x"), { scope: "archived", anchor: "x", ids: ["x"] });
});

test("shift-click takes the rows between as they are drawn, either way", () => {
  const from = toggled(NO_SELECTION, "live", "c");
  assert.deepEqual([...ranged(from, "live", drawn, "a").ids].sort(), ["a", "b", "c"]);
  const again = ranged(ranged(from, "live", drawn, "a"), "live", drawn, "d");
  assert.equal(again.anchor, "c");
  assert.equal(again.ids.length, 4);
});

test("an anchor that isn't on show leaves just the row", () => {
  const from = toggled(NO_SELECTION, "live", "gone");
  assert.deepEqual(ranged(from, "live", drawn, "b"), { scope: "live", anchor: "b", ids: ["gone", "b"] });
  assert.deepEqual(ranged(from, "archived", drawn, "b").ids, ["b"]);
});

test("what is hidden leaves the selection, and nothing else changes", () => {
  const both = ranged(toggled(NO_SELECTION, "live", "a"), "live", drawn, "b");
  assert.equal(pruned(both, new Set(drawn)), both);
  assert.deepEqual(pruned(both, new Set(["b"])).ids, ["b"]);
});
