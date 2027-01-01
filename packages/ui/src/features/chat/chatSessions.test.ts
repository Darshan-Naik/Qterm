import assert from "node:assert/strict";
import { test } from "node:test";
import { createChatSessions } from "./chatSessions.ts";
import type { ChatItem, ChatState } from "./types.ts";

const user = (id: string, text = id): ChatItem => ({ kind: "user", id, text });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(keep?: number) {
  const reads: string[] = [];
  const chats = createChatSessions(
    {
      state: async (id) => {
        reads.push(id);
        return { sessionId: id, seq: 1, items: [user(`${id}-1`)], working: false } as ChatState;
      },
      side: async () => null,
      models: async () => null,
    },
    keep
  );
  const show = (id: string) => {
    const leave = chats.subscribe(id, () => undefined);
    chats.open(id);
    return leave;
  };
  return { chats, reads, show };
}

test("a chat whose tab was left keeps up, and is there at once when shown again", async () => {
  const { chats, reads, show } = setup();
  const leave = show("a");
  assert.equal(chats.view("a").loaded, false);
  await settle();
  assert.equal(chats.view("a").loaded, true);
  leave();
  chats.apply({ type: "item", sessionId: "a", item: user("a-2") });
  chats.apply({ type: "working", sessionId: "a", seq: 5, working: true });
  show("a");
  const { state, loaded } = chats.view("a");
  assert.equal(loaded, true);
  assert.equal(state.working, true);
  assert.deepEqual(state.items.map((i) => i.id), ["a-1", "a-2"]);
  assert.deepEqual(reads, ["a"]);
});

test("a cleared chat is read again", async () => {
  const { chats, reads, show } = setup();
  show("a")();
  await settle();
  chats.apply({ type: "cleared", sessionId: "a" });
  assert.deepEqual(chats.view("a").state.items, []);
  const leave = show("a");
  await settle();
  // On screen when it goes: what comes next may not be all of it.
  chats.apply({ type: "cleared", sessionId: "a" });
  chats.apply({ type: "state", sessionId: "a", seq: 9, state: { sessionId: "a", items: [], working: false } });
  leave();
  show("a");
  await settle();
  assert.deepEqual(reads, ["a", "a", "a"]);
});

test("only so many hidden chats are kept, never at the cost of one on screen", async () => {
  const { chats, reads, show } = setup(1);
  show("shown");
  show("a")();
  show("b")();
  await settle();
  show("b");
  show("a");
  show("shown");
  await settle();
  assert.deepEqual(reads, ["shown", "a", "b", "a"]);
  assert.equal(chats.view("shown").state.items.length, 1);
});

test("two panels on one chat read it once, and views change only with the chat", async () => {
  const { chats, reads, show } = setup();
  show("a");
  show("a");
  await settle();
  const before = chats.view("a");
  chats.apply({ type: "item", sessionId: "elsewhere", item: user("x") });
  assert.equal(chats.view("a"), before);
  assert.deepEqual(reads, ["a"]);
});

test("optimistic choices apply immediately, survive stale meta events, coalesce rapid clicks, and roll back on error", async () => {
  const { chats, show } = setup();
  show("a");
  await settle();
  chats.apply({
    type: "meta",
    sessionId: "a",
    seq: 2,
    state: { sessionId: "a", seq: 2, items: [], working: false, model: "sonnet", effort: "medium", permissionMode: "ask" },
  });

  // First click: opus
  const settleFirst = chats.optimisticChoice("a", { model: "opus", effort: "high" });
  assert.equal(chats.view("a").state.model, "opus");
  assert.equal(chats.view("a").state.effort, "high");

  // Unrelated in-flight meta event from Go (still on sonnet) must not flash back.
  chats.apply({
    type: "meta",
    sessionId: "a",
    seq: 3,
    state: { sessionId: "a", seq: 3, items: [], working: false, model: "sonnet", effort: "medium", permissionMode: "ask", contextUsed: 42 },
  });
  assert.equal(chats.view("a").state.model, "opus");
  assert.equal(chats.view("a").state.contextUsed, 42);

  // Rapid second click: haiku before first settles.
  const settleSecond = chats.optimisticChoice("a", { model: "haiku", effort: "" });
  assert.equal(chats.view("a").state.model, "haiku");
  assert.equal(chats.view("a").state.effort, "");

  // First click resolves late: must not overwrite or clear the newer pick.
  settleFirst({ sessionId: "a", seq: 4, model: "opus", effort: "high", permissionMode: "ask" });
  assert.equal(chats.view("a").state.model, "haiku");
  assert.equal(chats.view("a").state.effort, "");

  // Second click settles with Go's confirmed state.
  settleSecond({ sessionId: "a", seq: 5, model: "haiku", effort: "", permissionMode: "ask" });
  assert.equal(chats.view("a").state.model, "haiku");
  assert.equal(chats.view("a").state.effort, "");

  // Failed mode switch rolls back cleanly to baseState.
  const settleFail = chats.optimisticChoice("a", { permissionMode: "auto" });
  assert.equal(chats.view("a").state.permissionMode, "auto");
  settleFail();
  assert.equal(chats.view("a").state.permissionMode, "ask");
});

test("a chat whose events were missed is read again whole, over what was there", async () => {
  let answer = { sessionId: "a", seq: 90, items: [user("a-1", "old")], working: true } as ChatState;
  let reads = 0;
  const chats = createChatSessions({
    state: async () => {
      reads += 1;
      return answer;
    },
    side: async () => null,
    models: async () => null,
  });
  chats.subscribe("a", () => undefined);
  chats.open("a");
  await settle();
  // Its host started over: it counts from the beginning again.
  answer = { sessionId: "a", seq: 2, items: [user("a-1", "new"), user("a-2")], working: false } as ChatState;
  chats.reread(["a", "never-shown"]);
  assert.equal(chats.view("a").state.items[0].text, "old", "stays on screen until the answer");
  chats.apply({ type: "item", sessionId: "a", item: user("a-3") });
  await settle();
  const { state } = chats.view("a");
  assert.deepEqual(state.items.map((i) => i.text), ["new", "a-2", "a-3"]);
  assert.equal(state.working, false);
  assert.equal(reads, 2);
});
