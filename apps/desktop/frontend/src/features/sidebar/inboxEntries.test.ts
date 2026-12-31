import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionInfo } from "../../store/types.ts";
import {
  buildInboxEntries,
  entryActivity,
  entryBucket,
  entryHolds,
  nestSessions,
  type InboxOrchestratorLike,
} from "./inboxEntries.ts";

function s(id: string, extra: Partial<SessionInfo> = {}): SessionInfo {
  return { id, name: id, projectId: "p1", cwd: "/repo", ...extra };
}

test("sub-sessions nest under their parent; orphans stand alone", () => {
  const roots = nestSessions([
    s("a", { createdAt: "2026-01-01T00:00:00Z" }),
    s("b", { parentSessionId: "a" }),
    s("c", { parentSessionId: "gone", createdAt: "2026-01-02T00:00:00Z" }),
  ]);
  assert.deepEqual(
    roots.map((r) => r.session.id),
    ["a", "c"]
  );
  assert.equal(roots[0].children[0].session.id, "b");
});

test("entries: orchestrators first, then session trees with every id inside", () => {
  const orchestrator: InboxOrchestratorLike = {
    id: "t1",
    projectId: "p1",
    status: "active",
    leadSessionId: "lead",
    members: [{ sessionId: "m1" }],
  };
  const archived: InboxOrchestratorLike = { id: "t2", status: "archived", members: [] };
  const entries = buildInboxEntries([s("a"), s("b", { parentSessionId: "a", pinned: true })], [orchestrator, archived]);
  assert.deepEqual(
    entries.map((e) => e.key),
    ["orchestrator:t1", "a"]
  );
  assert.deepEqual(entries[0].ids, ["lead", "m1"]);
  assert.deepEqual(entries[1].ids, ["a", "b"]);
  // Only the top row's pin counts.
  assert.equal(entries[1].pinned, false);
});

test("an entry takes the loudest state inside it", () => {
  const [entry] = buildInboxEntries([s("a"), s("b", { parentSessionId: "a" })], []);
  assert.equal(entryBucket(entry, {}), "idle");
  assert.equal(entryBucket(entry, { a: "task_complete", b: "thinking" }), "working");
  assert.equal(entryBucket(entry, { a: "task_complete", b: "action_required" }), "needs-you");
});

test("an orchestrator waiting at a gate needs you; a finished one is idle", () => {
  const gated: InboxOrchestratorLike = { id: "t", status: "active", members: [{ sessionId: "m" }], openGate: {} };
  const done: InboxOrchestratorLike = { id: "d", status: "done", members: [{ sessionId: "x" }] };
  const [g, d] = buildInboxEntries([], [gated, done]);
  assert.equal(entryBucket(g, {}), "needs-you");
  assert.equal(entryBucket(d, { x: "action_required" }), "idle");
});

test("activity is the latest inside, falling back to start time", () => {
  const [entry] = buildInboxEntries([s("a"), s("b", { parentSessionId: "a" })], []);
  const started = new Map([
    ["a", 100],
    ["b", 50],
  ]);
  assert.equal(entryActivity(entry, {}, started), 100);
  assert.equal(entryActivity(entry, { b: 500 }, started), 500);
  assert.equal(entryHolds(entry, "b"), true);
  assert.equal(entryHolds(entry, null), false);
});

test("a schedule is filed by its latest run and dated by it", () => {
  const base = { projectId: "p1", enabled: true, createdAt: 42 };
  const run = { id: "r", scheduledFor: 0, trigger: "schedule" };
  const [running, waiting, idle] = buildInboxEntries(
    [],
    [],
    [
      { ...base, id: "a1", runs: [{ ...run, status: "running", startedAt: 200 }] },
      { ...base, id: "a2", runs: [{ ...run, status: "waiting", startedAt: 5, endedAt: 9 }] },
      { ...base, id: "a3", runs: [] },
    ]
  );
  assert.deepEqual([running, waiting, idle].map((e) => entryBucket(e, {})), ["working", "needs-you", "idle"]);
  assert.deepEqual([running, waiting, idle].map((e) => entryActivity(e, {}, new Map())), [200, 9, 42]);
});

test("schedules and an extension's background runs are entries of their own", () => {
  const schedule = {
    id: "nightly",
    projectId: "p1",
    enabled: true,
    createdAt: 7,
    runs: [{ id: "r", scheduledFor: 0, startedAt: 40, status: "waiting", trigger: "schedule" }],
  };
  const entries = buildInboxEntries(
    [
      s("a"),
      s("x1", { background: true, extensionId: "ext" }),
      s("x2", { background: true, extensionId: "ext" }),
      s("y", { background: true, extensionId: "ext", projectId: "p2" }),
    ],
    [],
    [schedule]
  );
  assert.deepEqual(
    entries.map((e) => [e.key, e.ids]),
    [
      ["schedule:nightly", []],
      ["extension:ext:p1", ["x1", "x2"]],
      ["extension:ext:p2", ["y"]],
      ["a", ["a"]],
    ]
  );
  assert.equal(entryBucket(entries[0], {}), "needs-you");
  assert.equal(entryActivity(entries[0], {}, new Map()), 40);
  assert.equal(entryBucket(entries[1], { x2: "thinking" }), "working");
});

test("a schedule holds the sessions it ran in, and answers for them", () => {
  const schedule = {
    id: "a1",
    projectId: "p1",
    enabled: true,
    createdAt: 10,
    runs: [{ id: "r", scheduledFor: 0, startedAt: 20, endedAt: 30, status: "completed", trigger: "schedule", sessionId: "ran" }],
  };
  const entries = buildInboxEntries([s("own"), s("ran", { createdBy: "schedule" })], [], [schedule]);
  assert.deepEqual(entries.map((e) => [e.key, e.ids]), [
    ["schedule:a1", ["ran"]],
    ["own", ["own"]],
  ]);
  assert.equal(entryBucket(entries[0], { ran: "action_required" }), "needs-you");
  assert.equal(entryActivity(entries[0], { ran: 50 }, new Map()), 50);
  assert.equal(entryActivity(entries[0], {}, new Map()), 30);
});
