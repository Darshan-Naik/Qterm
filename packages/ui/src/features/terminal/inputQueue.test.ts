import assert from "node:assert/strict";
import { test } from "node:test";
import { createInputQueue } from "./inputQueue.ts";

const key = (s: string) => new TextEncoder().encode(s);
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

test("keys go in the order they were typed, and never two calls at once", async () => {
  const sent: string[] = [];
  const settle: (() => void)[] = [];
  const typed = createInputQueue((id, bytes) => {
    sent.push(`${id}:${new TextDecoder().decode(bytes)}`);
    return new Promise<void>((resolve) => settle.push(resolve));
  });
  for (const k of "done") typed.send("a", key(k));
  typed.send("b", key("x"));
  assert.deepEqual(sent, ["a:d", "b:x"], "the first key of each waits for nothing");
  settle[0]();
  await tick();
  assert.deepEqual(sent, ["a:d", "b:x", "a:one"]);
  settle[2]();
  await tick();
  typed.send("a", key("!"));
  assert.equal(sent.at(-1), "a:!");
});

test("a call that fails doesn't hold up what comes after", async () => {
  const sent: string[] = [];
  const typed = createInputQueue(async (_, bytes) => {
    sent.push(new TextDecoder().decode(bytes));
    throw new Error("gone");
  });
  typed.send("a", key("1"));
  typed.send("a", key("2"));
  await tick();
  assert.deepEqual(sent, ["1", "2"]);
});
