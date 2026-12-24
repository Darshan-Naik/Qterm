import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { firstMarkdownLine, markdownPreview, parseInlineMarkdown, stripInlineMarkdown } from "./inlineMarkdown.ts";

describe("parseInlineMarkdown", () => {
  it("reads emphasis, code and links", () => {
    assert.deepEqual(parseInlineMarkdown("**Merged** [PR *14*](https://x.dev) into `main`"), [
      { kind: "strong", children: [{ kind: "text", text: "Merged" }] },
      { kind: "text", text: " " },
      {
        kind: "link",
        children: [
          { kind: "text", text: "PR " },
          { kind: "em", children: [{ kind: "text", text: "14" }] },
        ],
      },
      { kind: "text", text: " into " },
      { kind: "code", text: "main" },
    ]);
  });

  it("nests, and reads three stars as both", () => {
    assert.deepEqual(parseInlineMarkdown("***x***"), [
      { kind: "strong", children: [{ kind: "em", children: [{ kind: "text", text: "x" }] }] },
    ]);
    assert.equal(stripInlineMarkdown("**bold with *both* in it**"), "bold with both in it");
  });

  it("closes what a cut left open", () => {
    assert.deepEqual(parseInlineMarkdown("**Warning: it lo…"), [
      { kind: "strong", children: [{ kind: "text", text: "Warning: it lo…" }] },
    ]);
    assert.equal(stripInlineMarkdown("see [PR #14](https://x.dev/1…"), "see PR #14…");
  });
});

describe("stripInlineMarkdown", () => {
  const cases: [string, string][] = [
    ["keep user_id and _this_ word", "keep user_id and this word"],
    ["code `a*b*c` stays", "code a*b*c stays"],
    ["2 * 3 * 4", "2 * 3 * 4"],
    ["~~old~~ new<br>line <b>bold</b>", "old new line bold"],
    ["a Map<Key> survives", "a Map<Key> survives"],
    ["escaped \\*star\\*", "escaped *star*"],
    ["an unclosed ** mark", "an unclosed ** mark"],
    ["<https://x.dev>", "https://x.dev"],
  ];
  for (const [source, plain] of cases) it(source, () => assert.equal(stripInlineMarkdown(source), plain));
});

describe("firstMarkdownLine", () => {
  it("skips what says nothing and drops block marks", () => {
    assert.equal(firstMarkdownLine("\n---\n## **Done** ##\nmore"), "**Done**");
    assert.equal(firstMarkdownLine("---\ntitle: x\n---\nReal"), "Real");
    assert.equal(firstMarkdownLine("- [x] shipped"), "shipped");
    assert.equal(firstMarkdownLine("| a | b |\n|---|---|"), "a · b");
    assert.equal(firstMarkdownLine("#123 is fixed"), "#123 is fixed");
    assert.equal(firstMarkdownLine(undefined), "");
  });
});

describe("markdownPreview", () => {
  it("clips the text, not the marks", () => {
    assert.equal(markdownPreview("**Done** checking", 8), "Done ch…");
    assert.equal(markdownPreview("[ok](https://a.very/long/address)", 8), "ok");
  });
});
