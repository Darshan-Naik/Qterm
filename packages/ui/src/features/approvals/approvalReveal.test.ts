import assert from "node:assert/strict";
import { test } from "node:test";
import { consumeApprovalReveal, noteApprovalReveal, REVEAL_EXPIRY_MS } from "./approvalReveal.ts";

test("a noted reveal is consumed once by its own session within the window", () => {
  noteApprovalReveal("s1", 1000);
  assert.equal(consumeApprovalReveal("s2", 1100), false);
  assert.equal(consumeApprovalReveal("s1", 1000 + REVEAL_EXPIRY_MS), true);
  assert.equal(consumeApprovalReveal("s1", 1000 + REVEAL_EXPIRY_MS), false);
});

test("an expired reveal is dropped", () => {
  noteApprovalReveal("s1", 1000);
  assert.equal(consumeApprovalReveal("s1", 1000 + REVEAL_EXPIRY_MS + 1), false);
  assert.equal(consumeApprovalReveal("s1", 1000), false);
});
