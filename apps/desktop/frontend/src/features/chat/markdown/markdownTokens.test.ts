import assert from "node:assert/strict";
import { test } from "node:test";
import type { Tokens } from "marked";
import { embedOf } from "../embeds.ts";
import { decodeEntities, fenceKind, htmlText, isClosedFence, lexMarkdown, mediaRow } from "./markdownTokens.ts";

const NONE = new Set<string>();
const fence = (source: string) => lexMarkdown(source).find((t) => t.type === "code") as Tokens.Code;

test("a fence goes to the card for its language", () => {
  assert.equal(fenceKind(fence("```bash\necho hi\n```"), NONE), "shell");
  assert.equal(fenceKind(fence("```mermaid\nflowchart TD\n  A-->B\n```"), NONE), "mermaid");
  assert.equal(fenceKind(fence("```chart\n{}\n```"), NONE), "chart");
  assert.equal(fenceKind(fence("```py\nx\n```"), NONE), "code");
  assert.equal(fenceKind(fence("    indented"), NONE), "code");
});

test("an extension's language wins over the built-in card", () => {
  assert.equal(fenceKind(fence("```Chart\n{}\n```"), new Set(["chart"])), "extension");
});

test("a fence still being written stays code", () => {
  assert.equal(fenceKind(fence("```chart\n{"), new Set(["chart"])), "code");
  assert.equal(isClosedFence(fence("```bash")), false);
  // A shorter fence inside a longer one doesn't end it.
  assert.equal(isClosedFence(fence("````md\n```\nx\n```")), false);
  assert.equal(isClosedFence(fence("````md\n```\nx\n```\n````")), true);
});

test("a line of only embedded files is a row of media", () => {
  const [line] = lexMarkdown("![one](/a/b.png) ![two](</p/a b.mp4>)");
  assert.deepEqual(mediaRow(line)?.map((i) => [i.alt, i.embed.kind]), [["one", "image"], ["two", "video"]]);
  assert.equal(mediaRow(lexMarkdown("see ![one](/a/b.png)")[0]), null);
  assert.equal(mediaRow(lexMarkdown("![doc](/a/b.pdf)")[0]), null);
  assert.equal(mediaRow(lexMarkdown("plain")[0]), null);
});

test("what an embed stands for", () => {
  assert.deepEqual(embedOf("file:///a/my%20clip.MOV"), { from: "disk", kind: "video", path: "/a/my clip.MOV" });
  assert.deepEqual(embedOf("https://x.dev/pic?w=1"), { from: "web", kind: "image", url: "https://x.dev/pic?w=1" });
  assert.equal(embedOf("https://x.dev/clip.mp4?t=1").kind, "link");
  assert.equal(embedOf("/a/100%.png").kind, "image");
});

test("nested lists and tasks keep their shape", () => {
  const [list] = lexMarkdown("- [x] done\n  - inner") as Tokens.List[];
  assert.equal(list.items[0].task, true);
  assert.ok(list.items[0].tokens.some((t) => t.type === "list"));
});

test("escapes and raw HTML read as text", () => {
  assert.equal(decodeEntities("a &amp;&lt;b&gt; &#39;&#x2192; &nope;"), "a &<b> '→ &nope;");
  assert.equal(htmlText("<br/>"), "\n");
  assert.equal(htmlText("<!-- hidden -->"), "");
  assert.equal(htmlText("<script>x</script>"), "<script>x</script>");
});
