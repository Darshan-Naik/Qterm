import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SessionState } from "../store/types.ts";
import { applySessionState, backgroundDetail, type SessionStateRecords } from "./sessionStates.ts";

const empty: SessionStateRecords = {
  sessionStates: {},
  paneAnimations: {},
  sessionNotices: {},
  sessionNoticeAt: {},
  sessionActivityAt: {},
};

function state(patch: Partial<SessionState>): SessionState {
  return {
    sessionId: "s",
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
    since: 100,
    lastEventAt: 200,
    ...patch,
  };
}

describe("applySessionState", () => {
  it("records work and stamps it", () => {
    const next = applySessionState(empty, state({ status: "editing", working: true }));
    assert.equal(next.paneAnimations.s, "editing");
    assert.equal(next.sessionActivityAt.s, 200);
  });

  it("does not stamp a session that only opened, or a terminal's own notification", () => {
    assert.deepEqual(applySessionState(empty, state({})).sessionActivityAt, {});
    const flagged = applySessionState(empty, state({ status: "action_required", flagged: true, notice: "Built" }));
    assert.deepEqual(flagged.sessionActivityAt, {});
    assert.equal(flagged.sessionNotices.s, "Built");
    assert.equal(flagged.sessionNoticeAt.s, 100);
  });

  it("drops the notice once it is answered", () => {
    const asked = applySessionState(empty, state({ status: "action_required", blocked: true, notice: "Run it?" }));
    const going = applySessionState(asked, state({ status: "thinking", working: true, lastEventAt: 300 }));
    assert.deepEqual(going.sessionNotices, {});
    assert.deepEqual(going.sessionNoticeAt, {});
  });

  it("forgets a session with no agent", () => {
    const working = applySessionState(empty, state({ status: "thinking", working: true }));
    const gone = applySessionState(working, state({ status: "none", agentUp: false }));
    assert.deepEqual(gone.paneAnimations, {});
    assert.deepEqual(gone.sessionStates, {});
    assert.equal(gone.sessionActivityAt.s, 200);
  });

  it("keeps the identity of what did not change", () => {
    const a = applySessionState(empty, state({ status: "thinking", working: true }));
    const b = applySessionState(a, state({ status: "thinking", working: true, tool: "Read" }));
    assert.equal(b.paneAnimations, a.paneAnimations);
    assert.equal(b.sessionNotices, a.sessionNotices);
    assert.equal(b.sessionActivityAt, a.sessionActivityAt);
  });
});

describe("backgroundDetail", () => {
  it("counts what is running", () => {
    assert.equal(backgroundDetail(undefined), "");
    assert.equal(backgroundDetail({ agents: 0, commands: 0 }), "");
    assert.equal(backgroundDetail({ agents: 0, commands: 1 }), "1 command running");
    assert.equal(backgroundDetail({ agents: 2, commands: 1 }), "2 agents and 1 command running");
  });
});
