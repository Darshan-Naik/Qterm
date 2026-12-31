import assert from "node:assert/strict";
import { test } from "node:test";
import type { SessionState } from "../store/types.ts";
import { nextNeed, sessionsThatNeedYou, type NeedsInput } from "./nextNeedsYou.ts";

const state = (over: Partial<SessionState>): SessionState => ({
  sessionId: "",
  status: "idle",
  alive: true,
  agentUp: true,
  working: false,
  blocked: false,
  flagged: false,
  unread: false,
  failed: false,
  compacting: false,
  agents: 0,
  commands: 0,
  since: 0,
  lastEventAt: 0,
  ...over,
});
const input = (over: Partial<NeedsInput>): NeedsInput => ({
  sessions: Object.keys(over.states ?? {}).map((id) => ({ id })),
  states: {},
  activityAt: {},
  orchestrators: [],
  bots: [],
  jobs: [],
  ...over,
});
const ids = (over: Partial<NeedsInput>) => sessionsThatNeedYou(input(over)).map((n) => n.sessionId);

test("waiting and failed come first, then unread, the longest waiting first", () => {
  const states = {
    unreadOld: state({ unread: true }),
    waitNew: state({ blocked: true, status: "action_required" }),
    failed: state({ failed: true, unread: true }),
    busy: state({ working: true, unread: true }),
    idle: state({}),
  };
  const activityAt = { unreadOld: 1, waitNew: 9, failed: 5, busy: 2, idle: 3 };
  assert.deepEqual(ids({ states, activityAt }), ["failed", "waitNew", "unreadOld"]);
});

test("a bot's worker only counts when it waits on the user", () => {
  const states = { done: state({ unread: true }), asks: state({}), stuck: state({ blocked: true }) };
  const jobs = [
    { botId: "b", sessionId: "done", status: "done" },
    { botId: "b", sessionId: "asks", status: "needs-you", question: "Which one?" },
    { botId: "b", sessionId: "stuck", status: "needs-you" },
  ];
  assert.deepEqual(ids({ states, jobs }), ["stuck"]);
});

test("a bot's unread replies count though its session is idle", () => {
  assert.deepEqual(ids({ states: { chat: state({}) }, bots: [{ id: "b", sessionId: "chat", unread: 2 }] }), ["chat"]);
});

test("a team asks while it runs: at its lead's gate, and in its members", () => {
  const states = { lead: state({}), m1: state({ blocked: true }), m2: state({ blocked: true }) };
  const members = [{ sessionId: "m1" }, { sessionId: "m2", state: "dismissed" }];
  const team = { id: "o", status: "awaiting-approval", leadSessionId: "lead", members };
  const needs = sessionsThatNeedYou(input({ states, orchestrators: [team] }));
  assert.deepEqual(needs.map((n) => [n.sessionId, n.orchestratorId]), [["lead", undefined], ["m1", "o"]]);
  assert.deepEqual(ids({ states, orchestrators: [{ ...team, status: "done" }] }), []);
});

test("goes round, and keeps its place when looking at one took it off the list", () => {
  const needs = sessionsThatNeedYou(
    input({ states: { a: state({ unread: true }), b: state({ unread: true }), c: state({ unread: true }) }, activityAt: { a: 1, b: 2, c: 3 } })
  );
  assert.equal(nextNeed(needs, null, null)?.sessionId, "a");
  assert.equal(nextNeed(needs, "c", null)?.sessionId, "a");
  const [a, ...left] = needs;
  assert.equal(nextNeed(left, "a", a)?.sessionId, "b");
  const [, b, c] = needs;
  assert.equal(nextNeed([a, c], "b", b)?.sessionId, "c");
  assert.equal(nextNeed([], "a", a), null);
});
