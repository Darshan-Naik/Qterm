import assert from "node:assert/strict";
import { test } from "node:test";
import { fixesIn, liveActivity, summarizeSteps } from "./stepSummary.ts";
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

test("summarizeSteps tells what is over from what isn't", () => {
  const items: ChatItem[] = [
    { kind: "tool", id: "1", name: "Read", status: "done" },
    { kind: "tool", id: "2", name: "Bash", status: "error" },
    { kind: "tool", id: "3", name: "Edit", status: "error", declined: true },
    { kind: "tool", id: "4", name: "Bash", status: "running" },
    { kind: "tool", id: "5", name: "Bash", status: "running" },
  ];
  assert.equal(
    summarizeSteps(items, new Set(["5"])),
    "Read a file, 1 command failed, declined an edit, running a command, wants to run a command"
  );
});

test("fixesIn lists each failed step's fixes once", () => {
  const items: ChatItem[] = [
    { kind: "tool", id: "1", status: "error", fixes: [{ kind: "reconnect", server: "gh" }] },
    { kind: "tool", id: "2", status: "error", fixes: [{ kind: "reconnect", server: "gh" }, { kind: "logs", server: "gh" }] },
    { kind: "tool", id: "3", status: "done", fixes: [{ kind: "retry" }] },
  ];
  assert.deepEqual(fixesIn(items).map((f) => f.kind), ["reconnect", "logs"]);
});

test("liveActivity names the step in progress", () => {
  const running = (name: string, input?: unknown): ChatItem => ({
    kind: "tool",
    id: name,
    name,
    status: "running",
    input,
  });
  assert.equal(liveActivity(running("Read", { file_path: "/a/b/app.ts" })), "Reading app.ts");
  assert.equal(liveActivity(running("Edit", {})), "Editing a file");
  assert.equal(liveActivity(running("Bash", { command: "ls" })), "Running a command");
  assert.equal(liveActivity(running("Skill", { skill: "lint" })), "Running skill /lint");
  assert.equal(liveActivity(running("mcp__github__create_issue")), "Using create issue");
  assert.equal(liveActivity(running("mcp__qterm__spawn_session")), "Starting a session");
  assert.equal(liveActivity(running("AskUserQuestion")), "Asking a question");
  assert.equal(liveActivity(running("TodoWrite", { todos: [{ content: "x", status: "pending" }] })), null);
  assert.equal(liveActivity({ kind: "tool", id: "d", name: "Read", status: "done" }), null);
  assert.equal(liveActivity({ kind: "thinking", id: "t" }), "Thinking");
  assert.equal(
    liveActivity({ kind: "notice", id: "compact:1", streaming: true }),
    "Compacting context"
  );
  assert.equal(liveActivity({ kind: "notice", id: "compact:1" }), null);
  assert.equal(liveActivity(undefined), null);
});
