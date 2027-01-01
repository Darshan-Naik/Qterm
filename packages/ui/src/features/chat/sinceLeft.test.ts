import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeSinceLeft } from "./sinceLeft.ts";
import type { ChatItem } from "./types.ts";

const tool = (name: string, status = "done", id = name): ChatItem => ({ kind: "tool", id, name, status });

test("says what came in", () => {
  const items: ChatItem[] = [tool("Edit"), tool("Write"), tool("Bash"), { kind: "assistant", id: "a", text: "Done" }];
  assert.equal(summarizeSinceLeft(items, [], false).label, "2 edits, 1 command, new reply");
  assert.equal(summarizeSinceLeft(items.slice(3), [], false).label, "New reply");
  assert.equal(summarizeSinceLeft([], [], true).label, "Jump to latest");
  assert.equal(summarizeSinceLeft([], [], false).label, "Scroll to bottom");
  assert.equal(summarizeSinceLeft(items, [], false, 3).label, "3 new");
});

test("what needs the user comes first, then what went wrong", () => {
  const failed = [tool("Edit"), tool("Bash", "error", "bad")];
  const waiting = summarizeSinceLeft(failed, [{ id: "1" }], true);
  assert.deepEqual([waiting.label, waiting.target, waiting.urgent], ["1 edit · waiting on an approval", "approval", true]);
  assert.equal(
    summarizeSinceLeft([], [{ id: "1", questions: [{ question: "?", options: [] }] }], true).label,
    "Waiting for an answer"
  );
  const error = summarizeSinceLeft(failed, [], false);
  assert.deepEqual([error.target, error.errorItemId], ["error", "bad"]);
  // Saying no to a call isn't an error.
  assert.equal(summarizeSinceLeft([{ ...tool("Bash", "error"), declined: true }], [], false).urgent, false);
});
