import { test } from "node:test";
import assert from "node:assert/strict";
import type { SessionInfo } from "../../store/types.ts";
import {
  buildInboxEntries,
  entryActivity,
  entryBucket,
  entryHolds,
  nestSessions,
  type InboxAutomationLike,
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

test("automations sit with orchestrators; archived ones are left out", () => {
  const live: InboxAutomationLike = {
    id: "a1",
    projectId: "p1",
    createdAt: 10,
    runs: [{ status: "running", startedAt: 200 }],
  };
  const waiting: InboxAutomationLike = { id: "a2", projectId: "p1", runs: [{ status: "waiting", startedAt: 5, endedAt: 9 }] };
  const idle: InboxAutomationLike = { id: "a3", projectId: "p1", createdAt: 42 };
  const archived: InboxAutomationLike = { id: "a4", projectId: "p1", archivedAt: 1 };
  const entries = buildInboxEntries([s("x")], [], [live, waiting, idle, archived]);
  assert.deepEqual(
    entries.map((e) => e.key),
    ["automation:a1", "automation:a2", "automation:a3", "x"]
  );
  const [running, w, i] = entries;
  assert.equal(entryBucket(running, {}), "working");
  assert.equal(entryBucket(w, {}), "needs-you");
  assert.equal(entryBucket(i, {}), "idle");
  assert.equal(entryActivity(running, {}, new Map()), 200);
  assert.equal(entryActivity(w, {}, new Map()), 9);
  assert.equal(entryActivity(i, {}, new Map()), 42);
});
