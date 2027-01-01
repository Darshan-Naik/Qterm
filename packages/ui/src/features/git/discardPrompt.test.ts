import assert from "node:assert/strict";
import test from "node:test";
import { discardPrompt } from "./discardPrompt.ts";

test("says when files are deleted rather than restored", () => {
  assert.equal(discardPrompt([{ code: " M" }], false, "a.ts").title, "Discard changes to a.ts?");
  assert.equal(discardPrompt([{ code: "??" }], false, "a.ts").title, "Delete a.ts?");
  const mixed = discardPrompt([{ code: " M" }, { code: "??" }], false, "2 files");
  assert.equal(mixed.description, "1 new file will be deleted. This cannot be undone.");
});

test("a staged new file goes too, but only when discarding what is staged", () => {
  assert.equal(discardPrompt([{ code: "A " }], true, "a.ts").confirmLabel, "Delete");
  assert.equal(discardPrompt([{ code: "AM" }], false, "a.ts").confirmLabel, "Discard");
});
