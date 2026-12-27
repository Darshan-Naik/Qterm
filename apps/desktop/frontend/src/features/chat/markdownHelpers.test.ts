import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  closingReplyPreview,
  computeTurnSummaries,
  parseInlineCodeFilePath,
  parseMarkdownFileHref,
  tokenizeUserMessage,
} from "./markdownHelpers.ts";
import type { ChatItem } from "./types.ts";

describe("markdownHelpers file links", () => {
  it("parses inline code file paths with optional line numbers", () => {
    assert.deepEqual(parseInlineCodeFilePath("src/app.ts:42"), { path: "src/app.ts", line: 42 });
    assert.deepEqual(parseInlineCodeFilePath("apps/desktop/main.go"), { path: "apps/desktop/main.go", line: undefined });
    assert.deepEqual(parseInlineCodeFilePath("package.json:10:2"), { path: "package.json", line: 10 });
    assert.equal(parseInlineCodeFilePath("foo.bar()"), null);
    assert.equal(parseInlineCodeFilePath("v1.2.3"), null);
    assert.equal(parseInlineCodeFilePath("https://example.com/a.ts"), null);
    assert.equal(parseInlineCodeFilePath("yes/no"), null);
  });

  it("parses markdown file hrefs and file:// URLs", () => {
    assert.deepEqual(parseMarkdownFileHref("src/app.ts#L12"), { path: "src/app.ts", line: 12 });
    assert.deepEqual(parseMarkdownFileHref("file:///Users/dev/repo/main.go#L42-L50"), {
      path: "/Users/dev/repo/main.go",
      line: 42,
    });
    assert.equal(parseMarkdownFileHref("https://github.com/a/b"), null);
    assert.equal(parseMarkdownFileHref("#section"), null);
  });
});

describe("tokenizeUserMessage", () => {
  it("highlights /command, @file, and $skill tokens while preserving text", () => {
    const tokens = tokenizeUserMessage('Please /review @src/app.ts, @"my dir/a.md" with $audit and me@example.com');
    assert.deepEqual(tokens, [
      { kind: "text", value: "Please " },
      { kind: "command", value: "/review" },
      { kind: "text", value: " " },
      { kind: "file", value: "@src/app.ts", path: "src/app.ts" },
      { kind: "text", value: ", " },
      { kind: "file", value: '@"my dir/a.md"', path: "my dir/a.md" },
      { kind: "text", value: " with " },
      { kind: "skill", value: "$audit" },
      { kind: "text", value: " and me@example.com" },
    ]);
  });

  it("picks out MCP servers and leaves paths alone", () => {
    assert.deepEqual(tokenizeUserMessage("ask @mcp:linear/list_issues, then look in /usr/bin"), [
      { kind: "text", value: "ask " },
      { kind: "mcp", value: "@mcp:linear/list_issues" },
      { kind: "text", value: ", then look in /usr/bin" },
    ]);
  });
});

describe("computeTurnSummaries & closingReplyPreview", () => {
  it("summarizes edited files and time per completed turn", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "Fix bug", durationMs: 65_000 },
      { kind: "tool", id: "t1", name: "Edit", input: { file_path: "/repo/src/a.ts" }, durationMs: 1200 },
      { kind: "tool", id: "t2", name: "Edit", input: { file_path: "/repo/src/b.ts" }, durationMs: 2300 },
      { kind: "tool", id: "t3", name: "Edit", input: { file_path: "/repo/src/a.ts" } },
      { kind: "assistant", id: "a1", text: "Fixed both files." },
      { kind: "user", id: "u2", text: "Now refactor" },
      { kind: "tool", id: "t4", name: "Write", input: { file_path: "/repo/src/c.ts" } },
    ];
    const whileWorking = computeTurnSummaries(items, true, "/repo");
    assert.deepEqual(whileWorking.get("a1"), { files: ["src/a.ts", "src/b.ts"], durationMs: 65_000 });
    assert.equal(whileWorking.has("t4"), false);

    const afterDone = computeTurnSummaries(items, false, "/repo");
    assert.deepEqual(afterDone.get("t4"), { files: ["src/c.ts"], durationMs: 0 });
  });

  it("times a turn that changed nothing, through what was steered into it", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "Look around", durationMs: 9000 },
      { kind: "assistant", id: "a1", text: "Looking." },
      { kind: "user", id: "u2", text: "Tests too", steered: true },
      { kind: "assistant", id: "a2", text: "All fine." },
      { kind: "tool", id: "s1", name: "Read", agentId: "helper" },
      { kind: "user", id: "u3", text: "Thanks", durationMs: 300 },
      { kind: "assistant", id: "a3", text: "Any time." },
    ];
    const done = computeTurnSummaries(items, false, "/repo");
    assert.deepEqual([...done], [["a2", { files: [], durationMs: 9000 }]]);
  });

  it("strips code fences and headings for minimap reply preview", () => {
    const preview = closingReplyPreview("## Done\n```ts\nconst x = 1;\n```\nUpdated **three** files.");
    assert.equal(preview, "Done Updated three files.");
  });
});
