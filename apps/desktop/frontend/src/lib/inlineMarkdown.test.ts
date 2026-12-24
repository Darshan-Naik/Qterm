import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeEntities, firstMarkdownLine, htmlText, lexInline, markdownPreview, stripInlineMarkdown } from "./inlineMarkdown.ts";

describe("lexInline", () => {
  const shape = (line: string) => lexInline(line).map((t) => t.type);

  it("reads emphasis, code and links", () => {
    assert.deepEqual(shape("**Merged** [PR *14*](https://x.dev) into `main`"), [
      "strong", "text", "link", "text", "codespan",
    ]);
  });

  it("closes what a cut left open", () => {
    assert.deepEqual(shape("**Warning: it lo…"), ["strong"]);
    assert.deepEqual(shape("run `npm ru…"), ["text", "codespan"]);
    assert.equal(stripInlineMarkdown("see [PR #14](https://x.dev/1…"), "see PR #14…");
    assert.equal(stripInlineMarkdown("`a**b` and 2 ** 3…"), "a**b and 2 ** 3…");
  });
});

describe("raw HTML and entities", () => {
  it("read as text", () => {
    assert.equal(decodeEntities("a &amp;&lt;b&gt; &#39;&#x2192; &nope;"), "a &<b> '→ &nope;");
    assert.equal(htmlText("<br/>"), "\n");
    assert.equal(htmlText("<!-- hidden -->"), "");
    assert.equal(htmlText("<script>x</script>"), "<script>x</script>");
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
