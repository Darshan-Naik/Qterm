import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { enterAction, escapeAction } from "./composerKeys.ts";

const base = { menuOpen: false, busy: false, canSend: false, queuedCount: 0 };

describe("composer keys", () => {
  it("Escape in the menu dismisses it and never touches the draft", () => {
    assert.equal(escapeAction({ ...base, menuOpen: true, busy: true, canSend: true }), "dismiss-menu");
  });

  it("Escape while busy stops the agent, taking the last message back when the box is empty", () => {
    assert.equal(escapeAction({ ...base, busy: true }), "retract");
    assert.equal(escapeAction({ ...base, busy: true, canSend: true }), "interrupt");
    assert.equal(escapeAction(base), "none");
  });

  it("Enter picks, sends, or steers with the oldest queued message", () => {
    assert.equal(enterAction({ ...base, menuOpen: true }), "pick");
    assert.equal(enterAction({ ...base, canSend: true, busy: true }), "send");
    assert.equal(enterAction({ ...base, busy: true, queuedCount: 2 }), "send-queued");
    assert.equal(enterAction(base), "none");
  });
});
