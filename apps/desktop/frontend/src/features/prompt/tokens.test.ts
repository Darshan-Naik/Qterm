import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { withReviewNotes } from "../review/noteText.ts";
import type { PromptNames } from "./invocations.ts";
import { readablePrompt } from "./readable.ts";
import { parseTokens, type ParseOptions } from "./tokens.ts";

const names: PromptNames = {
  commands: new Map([["review", { name: "review", description: "Reviews", skill: true }]]),
  servers: new Map([["linear", { name: "Linear" }]]),
};

const found = (text: string, options: ParseOptions = { names }) =>
  parseTokens(text, options).map((t) => {
    assert.equal(text.slice(t.start, t.end), t.raw);
    return [t.kind, t.label];
  });

describe("parseTokens", () => {
  it("finds every kind of tag in one line", () => {
    const text =
      "/review @src/app.ts:12 and @session:fix-login:3f2a for @project:web:p1, ask @agent:codex:codex/gpt-5.4 about https://github.com/a/b/pull/7 with @linear.";
    assert.deepEqual(found(text), [
      ["skill", "review"],
      ["file", "app.ts:12"],
      ["session", "fix-login"],
      ["project", "web"],
      ["agent", "codex"],
      ["pr", "#7"],
      ["mcp", "Linear"],
    ]);
  });

  it("takes a path with spaces in quotes, a folder, and a well-known bare name", () => {
    assert.deepEqual(
      parseTokens('look at @"my dir/a b.md", @src/lib/ and @Makefile.').map((t) => [t.raw, t.path, t.label]),
      [
        ['@"my dir/a b.md"', "my dir/a b.md", "a b.md"],
        ["@src/lib/", "src/lib/", "lib"],
        ["@Makefile", "Makefile", "Makefile"],
      ]
    );
  });

  it("leaves addresses, names, variables and paths in a draft as text", () => {
    assert.deepEqual(found("me@example.com @someone $HOME /tmp /usr/bin @. @..."), []);
  });

  it("takes any command or skill in a sent message, as it may be gone since", () => {
    assert.deepEqual(found("/ship it with $audit, not /usr/bin or $5", { sent: true }), [
      ["command", "ship"],
      ["skill", "audit"],
    ]);
  });

  it("finds comments by id in a draft and by number once sent", () => {
    const note = { id: "rn-1", path: "src/a.ts", line: 3, side: "modified" as const, text: "rename" };
    assert.deepEqual(found("fix @comment:rn-1 not @comment:gone or [comment 1]", { notes: [note] }), [["comment", "a.ts:3"]]);
    assert.deepEqual(found("fix [comment 1] not [comment 2]", { sent: true, notes: [note] }), [["comment", "a.ts:3"]]);
  });
});

describe("readablePrompt", () => {
  it("keeps the names and drops the ids", () => {
    assert.equal(
      readablePrompt("Carry on from @session:fix-login:3f2a, then (@agent:codex:codex/gpt-5.4) https://github.com/a/b/pull/7."),
      "Carry on from @fix-login, then (@codex) #7."
    );
  });

  it("leaves comments out, unless they are all there is", () => {
    const note = (text: string) => ({ path: "a.ts", line: 3, side: "modified" as const, text });
    assert.equal(readablePrompt(withReviewNotes("Fix [comment 1]", [note("x")])), "Fix");
    assert.equal(readablePrompt(withReviewNotes("", [note("rename\nthis")])), "Review comment: rename");
    assert.equal(readablePrompt(withReviewNotes("", [note("a"), note("b")])), "2 review comments");
  });
});
