import assert from "node:assert/strict";
import { test } from "node:test";
import { fixesIn, summarizeSteps } from "./stepSummary.ts";
import type { ChatItem } from "./types.ts";

test("summarizeSteps reads as what was done", () => {
  const items: ChatItem[] = [
    { kind: "tool", id: "1", name: "Read" },
    { kind: "tool", id: "2", name: "Read" },
    { kind: "tool", id: "3", name: "Bash" },
    { kind: "thinking", id: "4" },
    { kind: "tool", id: "5", name: "mcp__x__y" },
  ];
  assert.equal(summarizeSteps(items), "Read 2 files, ran a command, used a tool");
  assert.equal(summarizeSteps([{ kind: "thinking", id: "t" }]), "Thought");
});

test("fixesIn lists each failed step's fixes once", () => {
  const items: ChatItem[] = [
    { kind: "tool", id: "1", status: "error", fixes: [{ kind: "reconnect", server: "gh" }] },
    { kind: "tool", id: "2", status: "error", fixes: [{ kind: "reconnect", server: "gh" }, { kind: "logs", server: "gh" }] },
    { kind: "tool", id: "3", status: "done", fixes: [{ kind: "retry" }] },
  ];
  assert.deepEqual(fixesIn(items).map((f) => f.kind), ["reconnect", "logs"]);
});
