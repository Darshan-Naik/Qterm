import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  chooseField,
  hasChatChoices,
  sanitizeChatChoices,
} from "./chatChoices.ts";

describe("chat choices", () => {
  it("keeps only non-empty strings", () => {
    assert.deepEqual(sanitizeChatChoices({ model: " opus ", effort: "", permissionMode: 3 }), {
      model: "opus",
    });
    assert.deepEqual(sanitizeChatChoices(null), {});
    assert.equal(hasChatChoices({}), false);
    assert.equal(hasChatChoices({ effort: "high" }), true);
  });

  it("sets and clears single fields", () => {
    assert.deepEqual(chooseField({}, "effort", "low"), { effort: "low" });
    assert.deepEqual(chooseField({ effort: "low" }, "effort", ""), {});
  });
});
