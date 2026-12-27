import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { automationActivity, automationHint, automationState } from "./automationRows.ts";
import type { Automation, AutomationRun } from "./types.ts";

const automation = (id: string, over: Partial<Automation> = {}): Automation => ({
  id,
  projectId: "p",
  name: id,
  prompt: "",
  schedule: { kind: "interval", everyMinutes: 60 },
  sessionMode: "fresh",
  notify: "never",
  enabled: true,
  nextRunAt: 0,
  expiresAt: null,
  createdAt: 1,
  runs: [],
  ...over,
});
const run = (over: Partial<AutomationRun>): AutomationRun => ({
  id: "r",
  scheduledFor: 0,
  startedAt: 5,
  status: "completed",
  trigger: "schedule",
  ...over,
});

describe("automation state", () => {
  it("is the latest run's while there is one going", () => {
    assert.equal(automationState(automation("a", { runs: [run({ status: "running" })] })), "running");
    assert.equal(automationState(automation("a", { enabled: false, runs: [run({ status: "waiting" })] })), "waiting");
    assert.equal(automationState(automation("a", { runs: [run({ status: "failed" })] })), "scheduled");
    assert.equal(automationState(automation("a", { enabled: false })), "paused");
  });

  it("says what a run is doing, else when the next one is", () => {
    const now = 1_700_000_000_000;
    assert.equal(automationHint(automation("a", { runs: [run({ status: "running" })] }), now), "Running");
    assert.equal(automationHint(automation("a", { enabled: false }), now), "Paused");
    assert.equal(automationHint(automation("a", { nextRunAt: now + 18 * 60_000 }), now), "in 18m");
  });

  it("is dated by its latest run", () => {
    assert.equal(automationActivity(automation("a")), 1);
    assert.equal(automationActivity(automation("a", { runs: [run({ endedAt: 8 })] })), 8);
  });
});
