import assert from "node:assert/strict";
import { test } from "node:test";
import { badgeOf, segmentsOf, toneOf } from "./barLabels.ts";

test("a badge reads text, badge or count, and empty clears it", () => {
  assert.equal(badgeOf({ text: "3", badge: null, count: null }), "3");
  assert.equal(badgeOf({ badge: "new" }), "new");
  assert.equal(badgeOf({ count: 7 }), "7");
  assert.equal(badgeOf({ text: "", badge: null }), "");
  assert.equal(badgeOf({ count: 0 }), "");
});

test("segments keep only what has text, in the app's tones", () => {
  assert.deepEqual(segmentsOf([{ text: "2", tone: "warning" }, { tone: "error" }, null, { text: "1", tone: "pink" }]), [
    { text: "2", tone: "warning" },
    { text: "1", tone: undefined },
  ]);
  assert.equal(toneOf("ok"), "success");
});
