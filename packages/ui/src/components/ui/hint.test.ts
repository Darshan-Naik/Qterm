import assert from "node:assert/strict";
import { test } from "node:test";
import { splitHint, withKeys } from "./hint.ts";

test("a shortcut in brackets at the end is drawn apart", () => {
  assert.deepEqual(splitHint("Search (⌘K)"), { text: "Search", keys: "⌘K" });
  assert.deepEqual(splitHint("Close (Esc)"), { text: "Close", keys: "Esc" });
  assert.deepEqual(splitHint(withKeys("Previous match", "⇧↵")), { text: "Previous match", keys: "⇧↵" });
});

test("other brackets are words", () => {
  assert.deepEqual(splitHint("main (2 behind)"), { text: "main (2 behind)", keys: null });
  assert.deepEqual(splitHint("Escape (escape)"), { text: "Escape (escape)", keys: null });
  assert.equal(withKeys("Archive", undefined), "Archive");
});
