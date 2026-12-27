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
