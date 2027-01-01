import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseTaskMessage, parseTaskReport, startedSessionId, startsSession } from "./taskMessages.ts";

describe("taskMessages", () => {
  it("reads a task and who gave it", () => {
    const raw =
      "[Task from session · Fix the parser · id s1]\n\nReview the diff.\n\nAll of it.\n\n(From another agent session, not the user. Do the whole task yourself, then stop: your last message is what it gets back, so make it the full result.)";
    assert.deepEqual(parseTaskMessage(raw), {
      fromName: "Fix the parser",
      fromSessionId: "s1",
      body: "Review the diff.\n\nAll of it.",
    });
    assert.equal(parseTaskMessage("Review the diff."), null);
  });

  it("reads what came of one", () => {
    const raw =
      "[Delegated task held up · Review · id t1]\n\nIt waits.\n\n(From the app, about work you delegated. Not the user.)";
    assert.deepEqual(parseTaskReport(raw), { what: "held up", title: "Review", sessionId: "t1", body: "It waits." });
    assert.equal(parseTaskReport("[Delegated task lost · Review · id t1]\n\nx"), null);
  });

  it("knows the calls that start a session, whatever prefix they carry", () => {
    const call = (name: string) => startsSession({ kind: "tool", id: "1", name });
    assert.equal(call("mcp__qterm__delegate_task"), true);
    assert.equal(call("spawn_session"), true);
    assert.equal(call("mcp__qterm__list_sessions"), false);
    assert.equal(startsSession({ kind: "assistant", id: "1", text: "delegate_task" }), false);
  });

  it("finds the session in what the call returned", () => {
    assert.equal(startedSessionId('{\n  "ok": true,\n  "taskId": "ab-1_c"\n}'), "ab-1_c");
    assert.equal(startedSessionId('{"sessionId":"s9","name":"x"}'), "s9");
    assert.equal(startedSessionId("No agent."), null);
    assert.equal(startedSessionId(undefined), null);
  });
});
