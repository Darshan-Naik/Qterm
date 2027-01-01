import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { botPose, botPoseLabel, poseNeedsUser } from "./botPose.ts";
import { botRunLook, botRunsOf } from "./runs.ts";
import type { SessionInfo } from "../../store/types.ts";

describe("a bot's face", () => {
  it("shows the tool in hand, and what the user has to deal with over it", () => {
    assert.equal(botPose({ session: "searching", live: 0, needsYou: 0 }), "searching");
    assert.equal(botPose({ session: "running", live: 2, needsYou: 1 }), "needs-you");
    assert.equal(botPose({ session: "idle", live: 1, needsYou: 0 }), "working");
    assert.equal(botPose({ session: "idle", live: 0, needsYou: 0 }), "idle");
  });

  it("stays on a failed turn until the next one starts", () => {
    assert.equal(botPose({ session: "task_complete", failed: true, live: 1, needsYou: 1 }), "error");
    assert.equal(botPose({ session: "thinking", failed: true, live: 0, needsYou: 0 }), "thinking");
  });

  it("says it in words", () => {
    assert.equal(botPoseLabel("needs-you", { live: 2, needsYou: 1 }), "1 job needs you");
    assert.equal(botPoseLabel("working", { live: 2, needsYou: 0 }), "Working · 2 jobs");
    assert.ok(poseNeedsUser("error") && !poseNeedsUser("working"));
  });
});

describe("what a bot runs in projects", () => {
  const sessions: SessionInfo[] = [
    { id: "a", name: "Old", projectId: "p", cwd: "/", createdAt: "2026-01-01T00:00:00Z", botRun: { botId: "b", readOnly: true } },
    { id: "lead", name: "lead", projectId: "p", cwd: "/", createdAt: "2026-01-02T00:00:00Z", botRun: { botId: "b", readOnly: true } },
    { id: "handed", name: "Theirs", projectId: "p", cwd: "/", botRun: { botId: "b", readOnly: false } },
    { id: "other", name: "Other", projectId: "p", cwd: "/", botRun: { botId: "c", readOnly: true } },
  ];
  const teams = [{ id: "t", title: "Ship it", status: "active", leadSessionId: "lead" }];

  it("lists the ones it holds, newest first, a team by its title", () => {
    const runs = botRunsOf(sessions, teams, "b");
    assert.deepEqual(runs.map((r) => r.name), ["Ship it", "Old"]);
    assert.equal(runs[0].team?.id, "t");
  });

  it("says how each stands", () => {
    const idle = { blocked: false, working: false, status: "idle" } as const;
    assert.equal(botRunLook({}, idle).label, "Idle");
    assert.equal(botRunLook({}, { ...idle, working: true }).label, "Working");
    assert.equal(botRunLook({}, { ...idle, blocked: true }).needsYou, true);
    // A lead waits between steps: its team is still at it.
    assert.equal(botRunLook({ team: { id: "t", status: "active", waiting: false } }, idle).live, true);
    assert.equal(botRunLook({ team: { id: "t", status: "paused", waiting: false } }, idle).label, "Paused");
    assert.equal(botRunLook({ team: { id: "t", status: "active", waiting: true } }, idle).needsYou, true);
  });
});
