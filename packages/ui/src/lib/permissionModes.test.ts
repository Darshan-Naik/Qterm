import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { agentModes, modeInForce, MODE_ORDER } from "./permissionModes.ts";

describe("the mode a chat runs in", () => {
  it("falls to the next one down, never up", () => {
    assert.equal(modeInForce("auto", undefined, { noAuto: true }), "accept-edits");
    assert.equal(modeInForce("auto", undefined, null), "auto");
    assert.equal(modeInForce("full-access", ["ask", "plan"], null), "ask");
    assert.equal(modeInForce(undefined, undefined, null), "ask");
  });

  it("is what the agent does anyway where it can't be held back", () => {
    assert.equal(modeInForce("ask", ["full-access"], null), "full-access");
    assert.equal(modeInForce("ask", ["plan", "auto"], null), "auto");
  });

  it("offers an agent that doesn't say every mode", () => {
    assert.deepEqual(agentModes(undefined), [...MODE_ORDER]);
    assert.deepEqual(agentModes(["full-access"]), ["full-access"]);
  });
});
