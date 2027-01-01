import assert from "node:assert/strict";
import { test } from "node:test";
import { diffStats, parseChatDiff } from "./chatDiff.ts";

test("parseChatDiff reads bare hunks with line numbers", () => {
  const files = parseChatDiff(["@@ -3,2 +3,3 @@", " keep", "-old", "+new", "+more"].join("\n"));
  assert.equal(files.length, 1);
  assert.equal(files[0].path, undefined);
  assert.deepEqual(
    files[0].lines.map((l) => [l.kind, l.oldNo, l.newNo]),
    [
      ["hunk", null, null],
      ["context", 3, 3],
      ["del", 4, null],
      ["add", null, 4],
      ["add", null, 5],
    ]
  );
  assert.deepEqual(diffStats(files), { additions: 2, deletions: 1 });
});

test("parseChatDiff splits files on headers and strips a/ b/", () => {
  const diff = [
    "diff --git a/src/a.ts b/src/a.ts",
    "--- a/src/a.ts",
    "+++ b/src/a.ts",
    "@@ -1 +1 @@",
    "-x",
    "+y",
    "--- /dev/null",
    "+++ src/new.ts",
    "@@ -0,0 +1,2 @@",
    "+one",
    "+two",
    "\\ No newline at end of file",
  ].join("\n");
  const files = parseChatDiff(diff);
  assert.deepEqual(files.map((f) => f.path), ["src/a.ts", "src/new.ts"]);
  assert.deepEqual(files.map((f) => [f.additions, f.deletions]), [[1, 1], [2, 0]]);
});

test("parseChatDiff keeps a removed '--' line inside a hunk", () => {
  const files = parseChatDiff(["@@ -1,2 +1 @@", "--- not a header", " ok"].join("\n"));
  assert.equal(files.length, 1);
  assert.equal(files[0].deletions, 1);
  assert.equal(files[0].lines[1].text, "-- not a header");
});

test("parseChatDiff ignores an empty diff", () => {
  assert.deepEqual(parseChatDiff(""), []);
});
