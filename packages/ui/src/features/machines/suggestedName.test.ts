import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestedName } from "./suggestedName.ts";

test("a picked computer brings its name, never over one that was typed", () => {
  assert.equal(suggestedName("", "", "devbox"), "devbox");
  assert.equal(suggestedName("  ", "", "devbox"), "devbox");
  assert.equal(suggestedName("Work", "", "devbox"), "Work");
  assert.equal(suggestedName("Work", "devbox", "mini"), "Work");
});

test("picking another replaces what the first one filled in", () => {
  assert.equal(suggestedName("devbox", "devbox", "mini"), "mini");
  assert.equal(suggestedName("devbox", "devbox", ""), "");
});
