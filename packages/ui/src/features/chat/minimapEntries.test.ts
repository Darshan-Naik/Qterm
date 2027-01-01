import assert from "node:assert/strict";
import { test } from "node:test";
import { entryBeingRead, minimapEntries } from "./minimapEntries.ts";
import type { ChatItem } from "./types.ts";

const say = (kind: "user" | "assistant", id: string, text: string): ChatItem => ({ kind, id, text });
const promptOf = (item: ChatItem) => (item.text?.startsWith("[report]") ? null : (item.text ?? ""));

test("the user's messages, each with how it ended", () => {
  const items = [
    say("user", "u1", "one"),
    say("assistant", "a1", "Looking"),
    say("assistant", "a2", "**Done**"),
    say("user", "u2", "[report] from a worker"),
    say("assistant", "a3", "Noted"),
    say("user", "u3", "three"),
    say("assistant", "a4", "Writ"),
  ];
  const entries = minimapEntries(items, true, promptOf);
  assert.deepEqual(entries, [{ id: "u1", prompt: "one", reply: "Done" }, { id: "u3", prompt: "three" }]);
  assert.equal(minimapEntries([...items, say("assistant", "a4", "Writing on")], true, promptOf, entries), entries);
  assert.equal(minimapEntries(items, false, promptOf)[1].reply, "Writ");
});

test("the one being read is the last that starts above the line", () => {
  const entries = ["a", "b", "c", "d"].map((id) => ({ id }));
  const tops: Record<string, number> = { a: Number.NEGATIVE_INFINITY, b: -400, c: 50, d: 900 };
  assert.equal(entryBeingRead(entries, 96, (id) => tops[id]), "c");
  assert.equal(entryBeingRead(entries, -500, (id) => tops[id]), "a");
  assert.equal(entryBeingRead([], 96, () => 0), null);
});

test("unmounted entries below the viewport do not pull the active tick to the end", () => {
  const entries = ["a", "b", "c", "d", "e", "f"].map((id) => ({ id }));
  // Scrolled to the top: only a and b are mounted; c..f are virtualized below.
  const atTop: Record<string, number> = { a: 24, b: 500 };
  assert.equal(entryBeingRead(entries, 96, (id) => atTop[id] ?? Number.POSITIVE_INFINITY), "a");
  // Scrolled to the middle: a is virtualized above, e..f are virtualized below.
  const mid: Record<string, number> = { a: Number.NEGATIVE_INFINITY, b: -120, c: 40, d: 600 };
  assert.equal(entryBeingRead(entries, 96, (id) => mid[id] ?? Number.POSITIVE_INFINITY), "c");
  // Inside a long reply where no user messages are mounted, +/-Infinity locates the turn.
  const virtual: Record<string, number> = {
    a: Number.NEGATIVE_INFINITY,
    b: Number.NEGATIVE_INFINITY,
    c: Number.POSITIVE_INFINITY,
    d: Number.POSITIVE_INFINITY,
    e: Number.POSITIVE_INFINITY,
    f: Number.POSITIVE_INFINITY,
  };
  assert.equal(entryBeingRead(entries, 96, (id) => virtual[id]), "b");
});
