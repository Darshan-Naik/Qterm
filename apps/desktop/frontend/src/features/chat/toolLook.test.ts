import assert from "node:assert/strict";
import { test } from "node:test";
import { toolInvocation, toolLook, toolWords } from "./toolLook.ts";

test("a tool's name reads as words", () => {
  assert.equal(toolWords("mcp__server__bot_dispatch"), "Bot dispatch");
  assert.equal(toolWords("getPRStatus"), "Get PR status");
  assert.equal(toolWords("AskUserQuestion"), "Ask user question");
});

test("a call says where it stands", () => {
  const verb = (name: string, phase: Parameters<typeof toolLook>[1]) => toolLook(name, phase).verb;
  assert.equal(verb("Bash", "running"), "Running");
  assert.equal(verb("Bash", "waiting"), "Waiting for you");
  assert.equal(verb("AskUserQuestion", "waiting"), "Waiting for an answer");
  assert.equal(verb("Edit", "declined"), "Declined");
  assert.equal(verb("mcp__gh__create_issue", "failed"), "Create issue failed");
  assert.equal(verb("mcp__qterm__archive_session", "done"), "Archived session");
  assert.equal(verb("mcp__qterm__archive_session", "declined"), "Declined archive session");
});

test("the app's own tools have its badge, not a server's chip", () => {
  assert.equal(toolInvocation("mcp__plugin_qterm_qterm__list_projects", {}), null);
  assert.deepEqual(toolInvocation("mcp__gh__list", {}), { kind: "mcp", label: "gh" });
  assert.deepEqual(toolInvocation("Skill", { skill: "lint" }), { kind: "skill", label: "lint" });
});
