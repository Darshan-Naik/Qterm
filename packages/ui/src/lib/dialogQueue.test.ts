import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDialogLine, createDialogQueue } from "./dialogQueue.ts";

describe("dialog queue", () => {
  it("asks one question at a time, across kinds", async () => {
    const line = createDialogLine();
    const confirms = createDialogQueue<string, boolean>(line);
    const prompts = createDialogQueue<string, string | null>(line);

    const first = confirms.ask("delete?");
    const second = prompts.ask("name?");
    const third = confirms.ask("sure?");
    assert.equal(confirms.current()?.options, "delete?");
    assert.equal(prompts.current(), null);

    confirms.current()?.answer(true);
    assert.equal(await first, true);
    assert.equal(confirms.current(), null);
    assert.equal(prompts.current()?.options, "name?");

    prompts.current()?.answer("Ada");
    assert.equal(await second, "Ada");
    assert.equal(confirms.current()?.options, "sure?");
    confirms.current()?.answer(false);
    assert.equal(await third, false);
  });

  it("takes one answer to each question and tells listeners of each change", () => {
    const queue = createDialogQueue<string, boolean>(createDialogLine());
    let changes = 0;
    const off = queue.subscribe(() => (changes += 1));
    void queue.ask("a");
    const asked = queue.current();
    asked?.answer(true);
    assert.equal(changes, 2);
    void queue.ask("next");
    asked?.answer(true);
    assert.equal(queue.current()?.options, "next");
    queue.current()?.answer(true);
    assert.equal(changes, 4);
    off();
    void queue.ask("b");
    assert.equal(changes, 4);
  });
});
