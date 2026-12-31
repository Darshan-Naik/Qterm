import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveDraftOnPropChange } from "./instructionDraft.ts";

describe("resolveDraftOnPropChange", () => {
  it("loads an external change when the user hasn't typed", () => {
    assert.deepEqual(resolveDraftOnPropChange("old", "old", "new", null), { draft: "new", sent: null });
  });

  it("settles when our own save echoes back untouched, including trimmed whitespace", () => {
    const sent = { raw: "  keep short  ", trimmed: "keep short" };
    assert.deepEqual(resolveDraftOnPropChange("  keep short  ", "", "keep short", sent), {
      draft: "keep short",
      sent: null,
    });
  });

  it("keeps what the user kept typing when our save echoes back late", () => {
    const sent = { raw: "keep short", trimmed: "keep short" };
    assert.deepEqual(resolveDraftOnPropChange("keep short, no push", "", "keep short", sent), {
      draft: "keep short, no push",
      sent,
    });
  });

  it("keeps unsaved typing even when another writer changes the value", () => {
    assert.deepEqual(resolveDraftOnPropChange("my draft", "old", "someone else", null), {
      draft: "my draft",
      sent: null,
    });
  });
});
