import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  animForStatus,
  formatAge,
  latestActivity,
  rollupStatus,
  sessionRowTitle,
  sessionStatusDetail,
  statusCounts,
  statusOfAnim,
  statusOfSession,
} from "./sidebarStatus.ts";

describe("statusCounts", () => {
  it("counts what waits, works and is done, and leaves the idle out", () => {
    const anims = { a: "action_required", b: "editing", c: "thinking", d: "task_complete", e: "idle" } as const;
    assert.deepEqual(statusCounts(anims, ["a", "b", "c", "d", "e", "unknown"]), [1, 2, 1]);
  });
});

describe("rollupStatus", () => {
  it("ranks waiting over failed over working over done", () => {
    assert.equal(rollupStatus({ a: "task_complete", b: "editing" }, ["a", "b"]), "working");
    assert.equal(rollupStatus({ a: "editing", b: "action_required" }, ["a", "b"]), "waiting");
    assert.equal(rollupStatus({ a: "task_complete", b: "idle" }, ["a", "b"]), "done");
    assert.equal(
      rollupStatus({ a: "task_complete", b: "action_required" }, ["a", "b"], { a: { failed: true } }),
      "waiting"
    );
    assert.equal(
      rollupStatus({ a: "idle", b: "editing" }, ["a", "b"], { a: { failed: true } }),
      "failed"
    );
    assert.equal(
      rollupStatus({ a: "task_complete", b: "task_complete" }, ["a", "b"], { a: { failed: true } }),
      "failed"
    );
    // A new turn starting on the failed session clears its failed bucket until it ends.
    assert.equal(
      rollupStatus({ a: "thinking", b: "task_complete" }, ["a", "b"], { a: { failed: true } }),
      "working"
    );
  });

  it("is null when nothing is live", () => {
    assert.equal(rollupStatus({ a: "idle", b: "none" }, ["a", "b", "c"]), null);
    assert.equal(rollupStatus({ a: "editing" }, []), null);
  });

  it("only looks at the given ids", () => {
    assert.equal(rollupStatus({ a: "action_required", b: "running" }, ["b"]), "working");
  });
});

describe("status helpers", () => {
  it("maps anim states to buckets and back", () => {
    assert.equal(statusOfAnim("background"), "working");
    assert.equal(statusOfAnim("idle"), null);
    assert.equal(statusOfAnim(undefined), null);
    assert.equal(statusOfAnim(animForStatus("waiting")), "waiting");
    assert.equal(statusOfAnim(animForStatus("done")), "done");
    assert.equal(statusOfAnim(animForStatus("working")), "working");
    // A failure has its own mark, and mustn't pass for a request.
    assert.equal(statusOfSession(animForStatus("failed"), true), "failed");
  });

  it("prefers the notice for needs-input detail", () => {
    assert.equal(sessionStatusDetail("action_required", " Allow edit? "), "Allow edit?");
    assert.equal(sessionStatusDetail("action_required", ""), "Needs your input");
    assert.equal(sessionStatusDetail("editing"), "Editing");
    assert.equal(sessionStatusDetail("idle"), "");
  });

  it("joins name and detail without an em dash", () => {
    assert.equal(sessionRowTitle("Fix bug", "Editing"), "Fix bug · Editing");
    assert.equal(sessionRowTitle("Fix bug", ""), "Fix bug");
    assert.ok(!sessionRowTitle("a", "b").includes("—"));
  });
});

describe("latestActivity", () => {
  it("takes the newest activity, falling back to start time", () => {
    const sessions = [
      { id: "a", createdAt: "2026-01-01T00:00:00Z" },
      { id: "b", createdAt: "2026-01-02T00:00:00Z" },
    ];
    assert.equal(latestActivity(sessions, {}), Date.parse("2026-01-02T00:00:00Z"));
    const late = Date.parse("2026-01-05T00:00:00Z");
    assert.equal(latestActivity(sessions, { a: late }), late);
    assert.equal(latestActivity([], {}), 0);
  });
});

describe("formatAge", () => {
  const now = Date.parse("2026-06-01T12:00:00Z");
  it("reads as a short duration", () => {
    assert.equal(formatAge(now - 10_000, now), "now");
    assert.equal(formatAge(now - 5 * 60_000, now), "5m");
    assert.equal(formatAge(now - 3 * 3_600_000, now), "3h");
    assert.equal(formatAge(now - 2 * 86_400_000, now), "2d");
    assert.equal(formatAge(0, now), "");
  });
});

describe("sessionStatusDetail with work left running", () => {
  it("keeps showing it through later turns", () => {
    const extra = { background: "1 command running" };
    assert.equal(sessionStatusDetail("background", "", extra), "1 command running");
    assert.equal(sessionStatusDetail("thinking", "", extra), "Thinking · 1 command running");
    assert.equal(sessionStatusDetail("task_complete", "", extra), "Turn complete · 1 command running");
  });
  it("says a turn failed", () => {
    assert.equal(sessionStatusDetail("task_complete", "", { failed: true }), "Turn failed");
    assert.equal(sessionStatusDetail("idle", "", { failed: true }), "Turn failed");
    assert.equal(statusOfSession("task_complete", true), "failed");
    assert.equal(statusOfSession("idle", true), "failed");
    assert.equal(statusOfSession("thinking", true), "working");
  });
});
