import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeclined, waitingCallIds } from "./toolCalls.ts";
import type { ChatItem } from "./types.ts";

const call = (id: string, name: string, input: unknown, status = "running"): ChatItem => ({
  kind: "tool",
  id,
  name,
  input,
  status,
});

test("a request is about the call that holds the same", () => {
  const items = [
    call("1", "Bash", { command: "sleep 9" }),
    call("2", "Bash", { command: "rm x", description: "Tidy" }),
    call("3", "Read", { file_path: "/a" }),
  ];
  assert.deepEqual(waitingCallIds([{ toolName: "Bash", input: { description: "Tidy", command: "rm x" } }], items), ["2"]);
  // An agent that asks with the command alone.
  assert.deepEqual(waitingCallIds([{ toolName: "Bash", input: { command: "rm x" } }], items), ["2"]);
  assert.deepEqual(waitingCallIds([{ toolName: "Read", input: {} }], items), ["3"]);
  assert.deepEqual(waitingCallIds([{ itemId: "1", toolName: "Shell", input: {} }], items), ["1"]);
  assert.deepEqual(waitingCallIds([], items), []);
});

test("calls nothing tells apart are all waiting, and finished ones never", () => {
  const items = [call("1", "Bash", {}), call("2", "Bash", {}), call("3", "Bash", {}, "done")];
  assert.deepEqual(waitingCallIds([{ toolName: "Bash", input: { command: "ls" } }], items), ["1", "2"]);
});

test("declined is told by the mark, or by what the agent wrote down", () => {
  assert.equal(isDeclined({ status: "error", declined: true }), true);
  assert.equal(isDeclined({ status: "error", result: "The user declined this action. Stop." }), true);
  assert.equal(isDeclined({ status: "error", result: "exit 1" }), false);
  assert.equal(isDeclined({ status: "running", declined: true }), false);
});
