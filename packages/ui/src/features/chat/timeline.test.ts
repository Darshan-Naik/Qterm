import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTimeline, estimateEntrySize, groupSteps, splitSubAgentSteps } from "./timeline.ts";
import type { ChatItem } from "./types.ts";

const noPlan = () => false;
const tool = (id: string, extra: Partial<ChatItem> = {}): ChatItem => ({ kind: "tool", id, name: "Read", ...extra });

test("groupSteps folds consecutive tools and thoughts, keeps text apart", () => {
  const items: ChatItem[] = [
    { kind: "user", id: "u1", text: "hi" },
    { kind: "thinking", id: "t1", text: "hmm" },
    tool("a"),
    tool("b"),
    { kind: "assistant", id: "r1", text: "done" },
    { kind: "thinking", id: "t2", text: "again" },
  ];
  const out = groupSteps(items, noPlan);
  assert.deepEqual(
    out.map((e) => (e.kind === "steps" ? `steps:${e.items.length}` : e.item.id)),
    ["u1", "steps:3", "r1", "t2"]
  );
});

test("groupSteps leaves answered questions out", () => {
  const items: ChatItem[] = [
    tool("a"),
    { kind: "tool", id: "q", name: "AskUserQuestion", answers: { "Which?": "This" } },
    tool("b"),
  ];
  const out = groupSteps(items, noPlan);
  assert.deepEqual(out.map((e) => e.kind), ["steps", "item", "steps"]);
});

test("splitSubAgentSteps files a sub-agent's steps under the call that started it", () => {
  const items: ChatItem[] = [
    tool("task1", { name: "Task", agentId: "ag1" }),
    tool("s1", { agentId: "ag1" }),
    tool("plain"),
    tool("s2", { agentId: "ag1", name: "Bash" }),
    // Tagged with the call's own id before the agent's id was known.
    tool("task2", { name: "Agent" }),
    tool("s3", { agentId: "task2" }),
  ];
  const { main, subSteps } = splitSubAgentSteps(items);
  assert.deepEqual(main.map((i) => i.id), ["task1", "plain", "task2"]);
  assert.deepEqual(subSteps.get("task1")?.map((i) => i.id), ["s1", "s2"]);
  assert.deepEqual(subSteps.get("task2")?.map((i) => i.id), ["s3"]);
});

test("splitSubAgentSteps leaves steps whose agent has no call in view", () => {
  const items: ChatItem[] = [tool("s1", { agentId: "gone" }), tool("s2")];
  const { main, subSteps } = splitSubAgentSteps(items);
  assert.equal(main, items);
  assert.equal(subSteps.size, 0);
});

test("buildTimeline reuses unchanged entries and sub-step lists", () => {
  const user: ChatItem = { kind: "user", id: "u", text: "go" };
  const task: ChatItem = tool("task", { name: "Task", agentId: "x" });
  const sub: ChatItem = tool("s", { agentId: "x" });
  const reply: ChatItem = { kind: "assistant", id: "r", text: "a", streaming: true };
  const first = buildTimeline([user, task, sub, reply], noPlan);
  const second = buildTimeline([user, task, sub, { ...reply, text: "ab" }], noPlan, first);
  assert.equal(second.entries[0], first.entries[0]);
  assert.equal(second.entries[1], first.entries[1]);
  assert.notEqual(second.entries[2], first.entries[2]);
  const steps = second.entries[1];
  assert.equal(steps.kind === "steps" && steps.sub?.get("task")?.length, 1);
  assert.equal(second.subSteps.get("task"), first.subSteps.get("task"));
});

test("buildTimeline gives a step run a new identity when a sub-agent step lands", () => {
  const task: ChatItem = tool("task", { name: "Task", agentId: "x" });
  const first = buildTimeline([task, tool("s1", { agentId: "x" })], noPlan);
  const second = buildTimeline(
    [task, tool("s1", { agentId: "x" }), tool("s2", { agentId: "x" })],
    noPlan,
    first
  );
  assert.notEqual(second.entries[0], first.entries[0]);
});

test("estimateEntrySize scales with message length and stays compact for collapsed steps", () => {
  const steps = estimateEntrySize({ kind: "steps", key: "s1", items: [tool("a"), tool("b")] });
  const shortReply = estimateEntrySize({ kind: "item", key: "r1", item: { kind: "assistant", id: "r1", text: "Done." } });
  const longReply = estimateEntrySize({
    kind: "item",
    key: "r2",
    item: { kind: "assistant", id: "r2", text: Array.from({ length: 30 }, () => "Line of prose here.").join("\n") },
  });
  assert.equal(steps, 36);
  assert.ok(shortReply < longReply, `expected ${shortReply} < ${longReply}`);
  assert.ok(longReply <= 960);
});
