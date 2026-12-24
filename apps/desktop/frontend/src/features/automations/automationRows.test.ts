import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { automationActivity, automationState, rowAutomations } from "./automationRows.ts";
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

describe("rowAutomations", () => {
  it("leaves out what is archived or a listed session's own schedule", () => {
    const list = [
      automation("fresh", { sessionId: "s1" }),
      automation("bound", { sessionMode: "same", sessionId: "s1" }),
      automation("lost its session", { sessionMode: "same", sessionId: "gone" }),
      automation("never ran", { sessionMode: "same" }),
      automation("archived", { archivedAt: 9 }),
    ];
    assert.deepEqual(
      rowAutomations(list, new Set(["s1"])).map((a) => a.id),
      ["fresh", "lost its session", "never ran"]
    );
  });
});

describe("automation state", () => {
  it("is the latest run's while there is one going", () => {
    assert.equal(automationState(automation("a", { runs: [run({ status: "running" })] })), "running");
    assert.equal(automationState(automation("a", { enabled: false, runs: [run({ status: "waiting" })] })), "waiting");
    assert.equal(automationState(automation("a", { runs: [run({ status: "failed" })] })), "scheduled");
    assert.equal(automationState(automation("a", { enabled: false })), "paused");
  });

  it("is dated by its latest run", () => {
    assert.equal(automationActivity(automation("a")), 1);
    assert.equal(automationActivity(automation("a", { runs: [run({ endedAt: 8 })] })), 8);
  });
});
