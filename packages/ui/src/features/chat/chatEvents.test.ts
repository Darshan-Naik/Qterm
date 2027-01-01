import assert from "node:assert/strict";
import { test } from "node:test";
import { mapChatState, applyChatEvent, applyLoadedState, emptyChatState, upsertChatItem } from "./chatEvents.ts";
import type { ChatEvent, ChatItem, ChatState } from "./types.ts";

const item = (id: string, text = id): ChatItem => ({ kind: "assistant", id, text });
const ev = (e: Partial<ChatEvent>): ChatEvent => ({ sessionId: "s", type: "item", ...e });

test("an item replaces the one with its id, else goes last", () => {
  const items = upsertChatItem([item("a"), item("b")], item("a", "new"));
  assert.deepEqual(items.map((i) => i.text), ["new", "b"]);
  assert.deepEqual(upsertChatItem(items, item("c")).map((i) => i.id), ["a", "b", "c"]);
});

test("meta keeps the timeline and updates the rest", () => {
  const prev: ChatState = { ...emptyChatState("s"), seq: 3, items: [item("a")] };
  const next = applyChatEvent(prev, "s", ev({ type: "meta", seq: 4, state: { sessionId: "s", items: [], working: true, model: "m" } }));
  assert.equal(next.items, prev.items);
  assert.equal(next.model, "m");
  assert.equal(next.working, true);
});

test("a snapshot that arrives late is dropped", () => {
  const prev: ChatState = { ...emptyChatState("s"), seq: 9, working: false };
  const late = ev({ type: "meta", seq: 8, state: { sessionId: "s", items: [], working: true } });
  assert.equal(applyChatEvent(prev, "s", late), prev);
  assert.equal(applyChatEvent(prev, "s", ev({ type: "working", seq: 7, working: true })), prev);
});

test("the opening snapshot goes under what streamed while it was read", () => {
  const live = applyChatEvent(
    applyChatEvent(emptyChatState("s"), "s", ev({ item: item("b", "newer") })),
    "s",
    ev({ type: "working", seq: 5, working: true })
  );
  const loaded = applyLoadedState(live, "s", {
    sessionId: "s", seq: 2, working: false, items: [item("a"), item("b", "older")],
  });
  assert.deepEqual(loaded.items.map((i) => i.text), ["a", "newer"]);
  assert.equal(loaded.working, true);
});

test("keeps what is set up for the next message", () => {
  const st = mapChatState("s", { nextAgent: "codex", boosts: { speed: "fast" }, model: "m" });
  assert.deepEqual([st.nextAgent, st.boosts, st.model], ["codex", { speed: "fast" }, "m"]);
  assert.equal(mapChatState("s", {}).nextAgent, undefined);
});
