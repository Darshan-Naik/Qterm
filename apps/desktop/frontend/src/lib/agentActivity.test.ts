import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { agentActivityKey, deriveAgentActivity } from "./agentActivity.ts";

describe("deriveAgentActivity", () => {
  it("buckets sessions by urgency and sorts each bucket by recency", () => {
    const snap = deriveAgentActivity({
      sessions: [
        { id: "s1", name: "Old input", projectId: "p1", createdAt: "2026-01-01T00:00:00Z" },
        { id: "s2", name: "New input", projectId: "p1", createdAt: "2026-01-02T00:00:00Z" },
        { id: "s3", name: "Finished", projectId: "p2", createdAt: "2026-01-03T00:00:00Z" },
        { id: "s4", name: "Working CLI", projectId: "p2", createdAt: "2026-01-04T00:00:00Z" },
        { id: "s5", name: "Working Chat", projectId: "p1", createdAt: "2026-01-05T00:00:00Z" },
        { id: "s6", name: "Idle", projectId: "p1", createdAt: "2026-01-06T00:00:00Z" },
      ],
      projects: [
        { id: "p1", name: "backend", color: "#3b82f6" },
        { id: "p2", name: "web", color: "#10b981" },
      ],
      paneAnimations: {
        s1: "action_required",
        s2: "action_required",
        s3: "task_complete",
        s4: "tool_use",
        s5: "task_complete",
        s6: "none",
      },
      sessionNoticeAt: {
        s1: 1000,
        s2: 5000,
      },
      chatWorkingIds: new Set(["s5"]),
    });

    assert.deepEqual(
      snap.input.map((r) => r.sessionId),
      ["s2", "s1"],
    );
    assert.equal(snap.input[0].project, "backend");
    assert.equal(snap.input[0].color, "#3b82f6");
    assert.deepEqual(
      snap.done.map((r) => r.sessionId),
      ["s3"],
    );
    assert.deepEqual(
      snap.running.map((r) => r.sessionId),
      ["s5", "s4"],
    );
  });

  it("changes key when counts or labels change", () => {
    const a = deriveAgentActivity({
      sessions: [{ id: "s1", name: "One" }],
      projects: [],
      paneAnimations: { s1: "running" },
    });
    const b = deriveAgentActivity({
      sessions: [{ id: "s1", name: "One" }],
      projects: [],
      paneAnimations: { s1: "task_complete" },
    });
    assert.notEqual(agentActivityKey(a), agentActivityKey(b));
  });
});
