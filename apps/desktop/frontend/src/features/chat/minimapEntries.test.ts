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
  const tops: Record<string, number> = { b: -400, c: 50, d: 900 };
  assert.equal(entryBeingRead(entries, 96, (id) => tops[id]), "c");
  assert.equal(entryBeingRead(entries, -500, (id) => tops[id]), "a");
  assert.equal(entryBeingRead([], 96, () => 0), null);
});
