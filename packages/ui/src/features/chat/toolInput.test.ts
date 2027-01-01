import assert from "node:assert/strict";
import { test } from "node:test";
import { describeToolInput, editsToDiff, fieldLabel, filePathOf, inputEditStats, lineDiff, callSummary, relativeTo } from "./toolInput.ts";

test("an edit reads as the text it replaces, with its path relative to the session", () => {
  const view = describeToolInput({ file_path: "/repo/src/a.ts", old_string: "a", new_string: "b\nc" }, "/repo");
  assert.equal(view.type, "edits");
  if (view.type === "edits") {
    assert.equal(view.path, "src/a.ts");
    assert.deepEqual(view.edits, [{ oldText: "a", newText: "b\nc" }]);
  }
  assert.deepEqual(inputEditStats({ old_string: "a", new_string: "b\nc" }), { additions: 2, deletions: 1 });
});

test("a whole-file write is every line added", () => {
  const view = describeToolInput({ file_path: "x.md", content: "one\ntwo\n" });
  assert.equal(view.type, "edits");
  assert.deepEqual(inputEditStats({ file_path: "x.md", content: "one\ntwo\n" }), { additions: 2, deletions: 0 });
});

test("a command is the command, its purpose, then the rest", () => {
  const view = describeToolInput({ command: "ls -la", description: "List", timeout: 5000, run_in_background: true });
  assert.equal(view.type, "command");
  if (view.type === "command") {
    assert.equal(view.command, "ls -la");
    assert.equal(view.description, "List");
    assert.deepEqual(view.fields.map((f) => [f.label, f.text]), [["Time limit", "5s"], ["In the background", "Yes"]]);
  }
  const argv = describeToolInput({ command: ["git", "status"] });
  assert.equal(argv.type === "command" && argv.command, "git status");
});

test("a read is the file and the part asked for", () => {
  const view = describeToolInput({ file_path: "/r/a.ts", offset: 10, limit: 5 }, "/r");
  assert.deepEqual(view, { type: "read", path: "a.ts", range: "lines 10 to 14" });
});

test("anything else is its fields, named", () => {
  const view = describeToolInput({ pattern: "foo", outputMode: "content", empty: "" });
  assert.equal(view.type, "fields");
  if (view.type === "fields") assert.deepEqual(view.fields.map((f) => f.label), ["Pattern", "Output mode"]);
  assert.deepEqual(describeToolInput(undefined), { type: "none" });
  assert.deepEqual(describeToolInput("raw"), { type: "raw", text: "raw" });
});

test("helpers", () => {
  assert.equal(fieldLabel("subagent_type"), "Agent");
  assert.equal(fieldLabel("max_results"), "Max results");
  assert.equal(filePathOf({ notebook_path: "n.ipynb" }), "n.ipynb");
  assert.equal(filePathOf({}), null);
  assert.equal(relativeTo("/a/b/", "/a/b/c.ts"), "c.ts");
  assert.equal(relativeTo("/a/b", "/x/a/b/c.ts"), "/x/a/b/c.ts");
  assert.equal(relativeTo("/private/tmp/w", "/tmp/w/c.ts"), "c.ts");
  assert.equal(relativeTo("/tmp/w", "/private/tmp/w/c.ts"), "c.ts");
  assert.equal(editsToDiff([{ oldText: "x\n", newText: "" }]), "@@ -1,1 +0,0 @@\n-x");
});

test("only what an edit changed counts as changed", () => {
  assert.deepEqual(lineDiff("a\nb\nc\n", "a\nx\nc\nd\n"), [" a", "-b", "+x", " c", "+d"]);
  assert.deepEqual(lineDiff("", "a"), ["+a"]);
  assert.deepEqual(inputEditStats({ file_path: "f", old_string: "a\nb", new_string: "a\nc" }), { additions: 1, deletions: 1 });
  assert.equal(editsToDiff([{ oldText: "a\nb", newText: "a\nc" }]), "@@ -1,2 +1,2 @@\n a\n-b\n+c");
});

test("a command is shown to the letter, a path from the session's folder", () => {
  assert.equal(callSummary("cat /r/a.ts", { command: "cat /r/a.ts" }, "/r"), "cat /r/a.ts");
  assert.equal(callSummary("/r/a.ts", { file_path: "/r/a.ts" }, "/r"), "a.ts");
});
