import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findPathCandidates, ownerOf } from "./filePathLinks.ts";

const paths = (text: string) => findPathCandidates(text).map((c) => [c.path, c.line, c.column]);

describe("findPathCandidates", () => {
  it("reads path, path:line and path:line:col", () => {
    assert.deepEqual(paths("error in src/app.ts:12:5 here"), [["src/app.ts", 12, 5]]);
    assert.deepEqual(paths("at /Users/me/x/index.js:40"), [["/Users/me/x/index.js", 40, undefined]]);
    assert.deepEqual(paths("see README.md"), [["README.md", undefined, undefined]]);
  });

  it("reads tsc's (line,col)", () => {
    assert.deepEqual(paths("foo.ts(3,7): error TS2322"), [["foo.ts", 3, 7]]);
  });

  it("handles home, dot and file:// paths", () => {
    assert.deepEqual(paths("~/notes.md ./a/b.go ../c.rs"), [
      ["~/notes.md", undefined, undefined],
      ["./a/b.go", undefined, undefined],
      ["../c.rs", undefined, undefined],
    ]);
    assert.deepEqual(paths("file:///tmp/a%20b.txt:3"), [["/tmp/a b.txt", 3, undefined]]);
  });

  it("drops trailing punctuation", () => {
    const [c] = findPathCandidates("open lib/x.ts.");
    assert.equal(c.path, "lib/x.ts");
    assert.equal("open lib/x.ts.".slice(c.start, c.end), "lib/x.ts");
  });

  it("skips versions, words and URLs", () => {
    assert.deepEqual(paths("v1.2.3 hello done"), []);
    assert.deepEqual(paths("visit https://example.com/a/b.html now"), []);
  });

  it("gives offsets that cover the suffix", () => {
    const text = "  src/a.ts:9:2";
    const [c] = findPathCandidates(text);
    assert.equal(text.slice(c.start, c.end), "src/a.ts:9:2");
  });
});

describe("ownerOf", () => {
  const projects = [
    { id: "repo", path: "/w/repo" },
    { id: "wt", path: "/w/repo/.worktrees/feat" },
  ];

  it("picks the deepest project", () => {
    assert.deepEqual(ownerOf("/w/repo/src/a.ts", projects), { project: projects[0], rel: "src/a.ts" });
    assert.equal(ownerOf("/w/repo/.worktrees/feat/b.ts", projects)?.project.id, "wt");
    assert.equal(ownerOf("/elsewhere/c.ts", projects), null);
    assert.equal(ownerOf("/w/repository/c.ts", projects), null);
  });
});
