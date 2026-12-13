import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  closingReplyPreview,
  computeTurnSummaries,
  isTableStart,
  parseInlineCodeFilePath,
  parseMarkdownFileHref,
  parseTableCells,
  parseTableSeparator,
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

describe("markdownHelpers GFM tables", () => {
  it("detects and parses table headers, alignments, and cells", () => {
    assert.equal(isTableStart("| Name | Count |", "| --- | ---: |"), true);
    assert.equal(isTableStart("| Name | Count |", "| --- |"), false);
    assert.deepEqual(parseTableSeparator("| :--- | :---: | ---: |"), ["left", "center", "right"]);
    assert.deepEqual(parseTableCells("| alpha | beta \\| gamma | 3 |"), ["alpha", "beta | gamma", "3"]);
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
});

describe("computeTurnSummaries & closingReplyPreview", () => {
  it("summarizes edited files and duration per completed turn", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "Fix bug" },
      { kind: "tool", id: "t1", name: "Edit", input: { file_path: "/repo/src/a.ts" }, durationMs: 1200 },
      { kind: "tool", id: "t2", name: "Edit", input: { file_path: "/repo/src/b.ts" }, durationMs: 2300 },
      { kind: "tool", id: "t3", name: "Edit", input: { file_path: "/repo/src/a.ts" } },
      { kind: "assistant", id: "a1", text: "Fixed both files." },
      { kind: "user", id: "u2", text: "Now refactor" },
      { kind: "tool", id: "t4", name: "Write", input: { file_path: "/repo/src/c.ts" } },
    ];
    const whileWorking = computeTurnSummaries(items, true, "/repo");
    assert.deepEqual(whileWorking.get("a1"), { files: ["src/a.ts", "src/b.ts"], durationMs: 3500 });
    assert.equal(whileWorking.has("t4"), false);

    const afterDone = computeTurnSummaries(items, false, "/repo");
    assert.deepEqual(afterDone.get("t4"), { files: ["src/c.ts"], durationMs: 0 });
  });

  it("strips code fences and headings for minimap reply preview", () => {
    const preview = closingReplyPreview("## Done\n```ts\nconst x = 1;\n```\nUpdated **three** files.");
    assert.equal(preview, "Done Updated three files.");
  });
});
