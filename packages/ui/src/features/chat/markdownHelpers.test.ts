import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  closingReplyPreview,
  computeTurnSummaries,
  parseInlineCodeFilePath,
  parseMarkdownFileHref,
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

  it("records when the bot spoke instead of duration in bot chats", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "Status?", durationMs: 12_000 },
      { kind: "assistant", id: "a1", text: "Checking.", at: 1_700_000_000_000 },
      { kind: "assistant", id: "a2", text: "All green.", at: 1_700_000_060_000 },
    ];
    const done = computeTurnSummaries(items, false, "/repo", true);
    assert.deepEqual([...done], [["a2", { files: [], durationMs: 0, at: 1_700_000_060_000 }]]);
  });

  it("timestamps bot replies separately when internal job reports and mood tools are hidden", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "[Job done · PR 1 · Core · id j1]\nok" },
      { kind: "assistant", id: "a1", text: "PR 1 is ready.", at: 1_700_000_010_000 },
      { kind: "tool", id: "m1", name: "bot_express" },
      { kind: "user", id: "u2", text: "[Job done · PR 2 · Core · id j2]\nok" },
      { kind: "assistant", id: "a2", text: "\u2014", at: 1_700_000_020_000 },
      { kind: "user", id: "u3", text: "[Job done · PR 3 · Core · id j3]\nok" },
      { kind: "assistant", id: "a3", text: "PR 3 failed lint.", at: 1_700_000_030_000 },
    ];
    // Simulate hideQuietBotTurns: only a1 and a3 remain visible.
    const visible = new Set(["a1", "a3"]);
    const done = computeTurnSummaries(items, false, "/repo", true, visible);
    assert.deepEqual(
      [...done],
      [
        ["a1", { files: [], durationMs: 0, at: 1_700_000_010_000 }],
        ["a3", { files: [], durationMs: 0, at: 1_700_000_030_000 }],
      ]
    );
  });

  it("previews a reply by how it ended, without its markup", () => {
    const preview = closingReplyPreview("## Done\n```ts\nconst x = 1;\n```\nUpdated **three** files.");
    assert.equal(preview, "Updated three files.");
  });
});
