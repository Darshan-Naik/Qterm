import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  automationRowHint,
  automationRowState,
  sidebarAutomations,
  type SidebarAutomationLike,
} from "./sidebarAutomations.ts";

function a(id: string, extra: Partial<SidebarAutomationLike> = {}): SidebarAutomationLike {
  return { id, projectId: "p1", name: id, enabled: true, nextRunAt: 0, runs: [], ...extra };
}

describe("sidebar automations", () => {
  it("lists a project's live automations, active first, soonest next", () => {
    const list = [
      a("late", { nextRunAt: 300 }),
      a("paused", { enabled: false, nextRunAt: 50 }),
      a("soon", { nextRunAt: 100 }),
      a("archived", { archivedAt: 1 }),
      a("other", { projectId: "p2" }),
    ];
    const shown = sidebarAutomations(list, (pid) => pid === "p1");
    assert.deepEqual(
      shown.map((x) => x.id),
      ["soon", "late", "paused"]
    );
  });

  it("filters by name when a matcher is given", () => {
    const list = [a("nightly build"), a("weekly report")];
    const shown = sidebarAutomations(list, () => true, (name) => name.includes("week"));
    assert.deepEqual(
      shown.map((x) => x.id),
      ["weekly report"]
    );
    assert.deepEqual(sidebarAutomations(undefined, () => true), []);
  });

  it("a run in flight wins over the schedule", () => {
    const now = 1_700_000_000_000;
    const run = (status: string) => [{ id: "r", scheduledFor: 0, startedAt: 0, status, trigger: "schedule" }];
    assert.equal(automationRowState(a("x", { runs: run("running") })), "running");
    assert.equal(automationRowState(a("x", { enabled: false, runs: run("waiting") })), "waiting");
    assert.equal(automationRowState(a("x", { enabled: false, runs: run("completed") })), "paused");
    assert.equal(automationRowHint(a("x", { runs: run("running") }), now), "Running");
    assert.equal(automationRowHint(a("x", { enabled: false }), now), "Paused");
    assert.equal(automationRowHint(a("x", { nextRunAt: now + 18 * 60_000 }), now), "in 18m");
  });
});
