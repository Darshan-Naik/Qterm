import { test } from "node:test";
import assert from "node:assert/strict";
import { blameHoverMarkdown, escapeMarkdown } from "./blameHover.ts";

const commit = {
  hash: "abc1234def",
  author: "Ada",
  email: "ada@example.com",
  when: "Dec 3, 3:07 PM",
  subject: "fix: the *thing*",
  body: "First line\nsecond line\n\nNext paragraph",
  url: "https://github.com/acme/app/commit/abc1234def",
};

test("escapeMarkdown keeps commit text literal", () => {
  assert.equal(escapeMarkdown("a_b *c* [d](e)"), "a\\_b \\*c\\* \\[d\\]\\(e\\)");
});

test("blameHoverMarkdown shows the whole message and the pull request", () => {
  const md = blameHoverMarkdown(commit, { number: 42, title: "Fix it", url: "https://x/pr/42", state: "merged" });
  assert.match(md, /\*\*Ada\*\* \\<ada@example\\\.com\\>/);
  assert.match(md, /\*\*fix: the \\\*thing\\\*\*\*/);
  assert.match(md, /First line {2}\nsecond line\n\nNext paragraph/);
  assert.match(md, /\[abc1234\]\(https:\/\/github\.com\/acme\/app\/commit\/abc1234def\) · \[#42 Fix it\]\(https:\/\/x\/pr\/42\) · merged$/);
});

test("blameHoverMarkdown without a web link or pull request", () => {
  const md = blameHoverMarkdown({ ...commit, url: undefined, body: "" }, null);
  assert.ok(md.endsWith("`abc1234`"));
  assert.ok(!md.includes("#"));
});
