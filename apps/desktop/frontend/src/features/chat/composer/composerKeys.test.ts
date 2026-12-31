import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { enterAction, escapeAction, recallAction, tabAction } from "./composerKeys.ts";

const base = { busy: false, canSend: false, queuedCount: 0 };

describe("composer keys", () => {
  it("Escape while busy stops the agent, taking the last message back when the box is empty", () => {
    assert.equal(escapeAction({ ...base, busy: true }), "retract");
    assert.equal(escapeAction({ ...base, busy: true, canSend: true }), "interrupt");
    assert.equal(escapeAction(base), "none");
  });

  it("Enter sends, or steers with the oldest queued message", () => {
    assert.equal(enterAction({ ...base, canSend: true, busy: true }), "send");
    assert.equal(enterAction({ ...base, busy: true, queuedCount: 2 }), "send-queued");
    assert.equal(enterAction(base), "none");
  });

  it("Tab queues for after the turn while busy, else takes the suggestion", () => {
    const tab = { ...base, suggestion: true, shift: false };
    assert.equal(tabAction({ ...tab, busy: true, canSend: true }), "queue");
    assert.equal(tabAction({ ...tab, busy: true, canSend: true, shift: true }), "none");
    assert.equal(tabAction(tab), "suggest");
    assert.equal(tabAction({ ...tab, canSend: true }), "none");
  });

  it("Up and Down go through earlier messages, and through the lines of one first", () => {
    const at = (key: string, text: string, caret: number, recalling: boolean) =>
      recallAction({ key, text, selectionStart: caret, selectionEnd: caret, recalling });
    assert.equal(at("ArrowUp", "", 0, false), "older");
    assert.equal(at("ArrowUp", "half typed", 0, false), "none");
    assert.equal(at("ArrowUp", "half typed", 4, false), "none");
    assert.equal(at("ArrowUp", "one\ntwo", 7, true), "none");
    assert.equal(at("ArrowUp", "one\ntwo", 2, true), "older");
    assert.equal(at("ArrowDown", "one\ntwo", 2, true), "none");
    assert.equal(at("ArrowDown", "one\ntwo", 7, true), "newer");
    assert.equal(at("ArrowDown", "typing", 6, false), "none");
    assert.equal(at("Enter", "", 0, true), "none");
  });
});
