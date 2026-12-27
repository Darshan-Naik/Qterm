import assert from "node:assert/strict";
import { test } from "node:test";
import { currentNextStep, isBookkeepingCall, withoutBookkeeping } from "./turnCalls.ts";
import type { ChatItem } from "./types.ts";

const tool = (name: string, extra: Partial<ChatItem> = {}): ChatItem => ({
  kind: "tool",
  id: name,
  name,
  status: "done",
  ...extra,
});

test("the plan, the closing question, a bot's mood and tool lookups are not steps", () => {
  for (const name of [
    "TodoWrite",
    "mcp__qterm__update_plan",
    "mcp__plugin_qterm_control__wrap_up",
    "mcp__qterm__bot_express",
    "ToolSearch",
  ]) {
    assert.equal(isBookkeepingCall(tool(name)), true, name);
  }
});

test("a failed lookup, other servers' tools and the team's plan still show", () => {
  assert.equal(isBookkeepingCall(tool("ToolSearch", { status: "error" })), false);
  assert.equal(isBookkeepingCall(tool("mcp__other__wrap_up")), false);
  assert.equal(isBookkeepingCall(tool("mcp__other__update_plan")), false);
  assert.equal(isBookkeepingCall(tool("mcp__qterm__team_update_plan")), false);
  assert.equal(isBookkeepingCall(tool("Read")), false);
});

test("withoutBookkeeping keeps the list itself when nothing is hidden", () => {
  const plain = [tool("Read")];
  assert.equal(withoutBookkeeping(plain), plain);
  const mixed = [tool("Read"), tool("ToolSearch"), { kind: "nextstep", id: "n", text: "Go?" } as ChatItem];
  assert.deepEqual(withoutBookkeeping(mixed), [mixed[0]]);
});

test("only the last turn's question is offered, once the agent is done", () => {
  const first: ChatItem = { kind: "nextstep", id: "n1", text: "Ship?" };
  const second: ChatItem = { kind: "nextstep", id: "n2", text: "Tag it?" };
  const items: ChatItem[] = [
    { kind: "user", id: "u1", text: "go" },
    first,
    { kind: "assistant", id: "a1", text: "Done." },
    { kind: "user", id: "u2", text: "yes" },
    second,
    { kind: "assistant", id: "a2", text: "Shipped." },
  ];
  assert.equal(currentNextStep(items, false), second);
  assert.equal(currentNextStep(items, true), null);
  assert.equal(currentNextStep(items.slice(0, 4), false), null);
});
