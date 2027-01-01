import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AnimateState } from "../../store/types.ts";
import { memberStatus, teamTone, type LiveStates } from "./memberStatus.ts";
import { teamOf } from "./team.ts";

const seat = (sessionId: string, state = "active", reportsTo?: string) => ({ sessionId, state, reportsTo });
const live = (
  anims: Record<string, AnimateState>,
  states: Record<string, { failed?: boolean; agents?: number; commands?: number }> = {}
): LiveStates => ({
  paneAnimations: anims,
  sessionStates: Object.fromEntries(
    Object.entries(states).map(([id, s]) => [id, { failed: false, agents: 0, commands: 0, ...s }])
  ),
});
const said = (members: ReturnType<typeof seat>[], id: string, states: LiveStates) => {
  const { tone, label } = memberStatus(teamOf(members, "lead"), members.find((m) => m.sessionId === id)!, states);
  return [tone, label];
};

describe("memberStatus", () => {
  it("says what a member is doing", () => {
    const one = [seat("a")];
    assert.deepEqual(said(one, "a", live({ a: "compacting" })), ["working", "Compacting context"]);
    assert.deepEqual(said(one, "a", live({ a: "running" }, { a: { agents: 2 } })), [
      "working",
      "Running command · 2 agents running",
    ]);
    assert.deepEqual(said(one, "a", live({ a: "action_required" })), ["waiting", "Needs you"]);
    assert.deepEqual(said(one, "a", live({ a: "task_complete" })), ["done", "Done"]);
    assert.deepEqual(said(one, "a", live({})), ["idle", "Ready"]);
  });

  it("says a turn failed until the next one, though the team has it as blocked", () => {
    const one = [seat("a", "blocked")];
    assert.deepEqual(said(one, "a", live({ a: "idle" }, { a: { failed: true } })), ["failed", "Turn failed"]);
    assert.deepEqual(said([seat("a")], "a", live({ a: "thinking" }, { a: { failed: true } }))[0], "working");
    assert.deepEqual(said(one, "a", live({})), ["waiting", "Blocked"]);
    assert.deepEqual(said([seat("a", "dismissed")], "a", live({}, { a: { failed: true } }))[0], "released");
  });

  it("has a lead wait for its team, through whoever is waiting in between", () => {
    const team = [seat("lead"), seat("a", "active", "lead"), seat("b", "active", "a"), seat("c", "done")];
    const states = live({ lead: "task_complete", a: "task_complete", b: "editing" });
    assert.deepEqual(said(team, "lead", states), ["working", "Waiting on 1 teammate"]);
    assert.deepEqual(said(team, "a", states), ["working", "Waiting on 1 teammate"]);
    assert.deepEqual(said(team, "lead", live({ a: "thinking", c: "thinking" })), ["working", "Waiting on 2 teammates"]);
    assert.deepEqual(said(team, "lead", live({ lead: "task_complete" })), ["done", "Done"]);
  });
});

describe("teamTone", () => {
  const team = teamOf([seat("a"), seat("b"), seat("c", "dismissed")], "a");
  it("takes the loudest", () => {
    assert.equal(teamTone(team, live({ a: "thinking", b: "action_required" })), "waiting");
    assert.equal(teamTone(team, live({ a: "idle", b: "thinking" }, { a: { failed: true } })), "failed");
    assert.equal(teamTone(team, live({ a: "task_complete", b: "thinking" })), "working");
    assert.equal(teamTone(team, live({ a: "task_complete", b: "task_complete" })), "done");
    assert.equal(teamTone(team, live({ a: "task_complete" })), "idle");
    assert.equal(teamTone(teamOf([], "a"), live({})), "idle");
  });
});
