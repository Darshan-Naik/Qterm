import assert from "node:assert/strict";
import test from "node:test";
import { classifyLink, frontMatterAsCode, headingId, resolveFrom } from "./links.ts";

test("classifyLink", () => {
  const cases: [string, ReturnType<typeof classifyLink>][] = [
    ["https://a.dev/x", { kind: "web", url: "https://a.dev/x" }],
    ["//a.dev/x", { kind: "web", url: "https://a.dev/x" }],
    ["mailto:a@b.dev", { kind: "web", url: "mailto:a@b.dev" }],
    ["#set%20up", { kind: "anchor", id: "set up" }],
    ["docs/my%20file.md", { kind: "file", path: "docs/my file.md" }],
    ["../a.go#L12-L20", { kind: "file", path: "../a.go", line: 12 }],
    ["file:///p/a.md", { kind: "file", path: "/p/a.md" }],
    ["100%.md", { kind: "file", path: "100%.md" }],
    ["javascript:alert(1)", null],
    ["vscode://file/x", null],
    ["", null],
  ];
  for (const [href, want] of cases) assert.deepEqual(classifyLink(href), want, href);
});

test("resolveFrom", () => {
  assert.equal(resolveFrom("docs/guide/a.md", "../img/x.png"), "docs/img/x.png");
  assert.equal(resolveFrom("README.md", "./docs/a.md"), "docs/a.md");
  assert.equal(resolveFrom("README.md", "../out.md"), "");
  assert.equal(resolveFrom("/p/docs/a.md", "b.md"), "/p/docs/b.md");
  assert.equal(resolveFrom("docs/a.md", "/p/b.md"), "/p/b.md");
});

test("headingId", () => {
  assert.equal(headingId("Set up, the `CLI`!"), "set-up-the-cli");
  assert.equal(headingId("What's new"), "whats-new");
});

test("frontMatterAsCode", () => {
  assert.equal(frontMatterAsCode("---\nname: x\n---\n# Hi"), "```yaml\nname: x\n```\n\n# Hi");
  assert.equal(frontMatterAsCode("# Hi\n---\nmore\n---"), "# Hi\n---\nmore\n---");
});
