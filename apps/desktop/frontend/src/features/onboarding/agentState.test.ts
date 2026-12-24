import assert from "node:assert/strict";
import { test } from "node:test";
import { onboardingAgentState } from "./agentState.ts";

test("an agent is on, waits to be connected, or has to be got first", () => {
  const known = { installed: true, authStatus: "connected" };
  assert.deepEqual(onboardingAgentState({ integrated: true, installed: true }, known), { state: "ready", detail: "Connected" });
  assert.equal(onboardingAgentState({ integrated: true, available: true }, known).state, "connect");
  // Nothing of the app goes into it, so there is nothing to connect.
  assert.deepEqual(onboardingAgentState({ available: true }, undefined), { state: "ready", detail: "Ready" });
  // Hooks left behind by an agent that was removed don't make it usable.
  assert.equal(onboardingAgentState({ integrated: true, installed: true }, { installed: false }).state, "missing");
  assert.equal(onboardingAgentState({}, undefined).state, "missing");
});

test("signed out is said wherever it stands", () => {
  const out = { installed: true, authStatus: "not-signed-in" };
  assert.equal(onboardingAgentState({ integrated: true, installed: true }, out).state, "signed-out");
  assert.equal(onboardingAgentState({ integrated: true, available: true }, out).detail, "Not signed in");
});
