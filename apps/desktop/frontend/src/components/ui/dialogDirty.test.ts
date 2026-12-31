import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DialogDirtyTracker } from "./dialogDirty.ts";

const gone = () => ({ connected: false, value: "" });

describe("DialogDirtyTracker", () => {
  it("counts text while it differs from what was there", () => {
    const tracker = new DialogDirtyTracker<string>();
    let value = "";
    const live = () => ({ connected: true, value });
    tracker.recordBaseline("name", value);
    assert.equal(tracker.hasUnsavedText(live), false);
    value = "feat/login";
    assert.equal(tracker.hasUnsavedText(live), true);
    value = "";
    assert.equal(tracker.hasUnsavedText(live), false);
  });

  it("still counts what was typed in a section folded away", () => {
    const tracker = new DialogDirtyTracker<string>();
    tracker.recordBaseline("script", "");
    tracker.recordValue("script", "pnpm install");
    assert.equal(tracker.hasUnsavedText(gone), true);
    tracker.recordValue("script", "");
    assert.equal(tracker.hasUnsavedText(gone), false);
  });

  it("ignores a field the user never edited", () => {
    const tracker = new DialogDirtyTracker<string>();
    tracker.recordValue("branch", "wt-1");
    assert.equal(tracker.hasUnsavedText(() => ({ connected: true, value: "wt-1" })), false);
  });

  it("forgets once cleared", () => {
    const tracker = new DialogDirtyTracker<string>();
    tracker.recordBaseline("script", "");
    tracker.recordValue("script", "x");
    tracker.clear();
    assert.equal(tracker.hasUnsavedText(gone), false);
  });
});
