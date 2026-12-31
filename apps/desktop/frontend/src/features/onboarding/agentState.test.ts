import assert from "node:assert/strict";
import { test } from "node:test";
import { listSetupAgents, onboardingAgentState, setupAgentPick, sortSetupAgents } from "./agentState.ts";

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

test("the agent to start with is one that works", () => {
  const agent = (id: string, here = true, signedIn = false) => ({ id, here, signedIn });
  const list = [agent("missing", false), agent("out"), agent("in", true, true), agent("also", true, true)];
  assert.deepEqual(sortSetupAgents(list).map((a) => a.id), ["in", "also", "out", "missing"]);
  assert.equal(setupAgentPick(list, "", "out"), "in");
  assert.equal(setupAgentPick(list, "", "also"), "also");
  assert.equal(setupAgentPick(list, "out", "also"), "out");
  // One that isn't here can't be started with, picked or not.
  assert.equal(setupAgentPick(list, "missing", ""), "in");
  assert.equal(setupAgentPick([agent("out")], "", ""), "out");
  assert.equal(setupAgentPick([agent("missing", false)], "missing", ""), "");
});

test("setup list excludes plain and ranks signed-in, installed, then essential", () => {
  const clis = [
    { id: "plain", name: "Terminal", available: true, essential: true },
    { id: "optional", name: "Optional" },
    { id: "missing", name: "Missing", essential: true },
    { id: "out", name: "Signed Out", available: true },
    { id: "ready", name: "Ready", available: true },
  ];
  const installs = [
    { adapterId: "missing", installed: false },
    { adapterId: "out", installed: true, authStatus: "not-signed-in" },
    { adapterId: "ready", installed: true, authStatus: "connected" },
  ];
  assert.deepEqual(
    listSetupAgents(clis, installs).map((a) => a.id),
    ["ready", "out", "missing"]
  );
});
