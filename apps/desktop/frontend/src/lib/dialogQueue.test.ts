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

    confirms.settle(true);
    assert.equal(await first, true);
    assert.equal(confirms.current(), null);
    assert.equal(prompts.current()?.options, "name?");

    prompts.settle("Ada");
    assert.equal(await second, "Ada");
    assert.equal(confirms.current()?.options, "sure?");
    confirms.settle(false);
    assert.equal(await third, false);
  });

  it("ignores an answer to nothing and tells listeners of each change", () => {
    const queue = createDialogQueue<string, boolean>(createDialogLine());
    let changes = 0;
    const off = queue.subscribe(() => (changes += 1));
    queue.settle(true);
    assert.equal(changes, 0);
    void queue.ask("a");
    queue.settle(true);
    assert.equal(changes, 2);
    off();
    void queue.ask("b");
    assert.equal(changes, 2);
  });
});
