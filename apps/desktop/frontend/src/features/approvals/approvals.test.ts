import assert from "node:assert/strict";
import { test } from "node:test";
import type { ChatApproval } from "../chat/types.ts";
import { headingOf } from "./approvalHeading.ts";
import { approvalPath } from "./approvalPath.ts";
import { describeApproval } from "./describeApproval.ts";
import { hasHidden, lookalikes, oddSplitter } from "./oddText.ts";

const FOLDER = "/tmp/work/shop";
const HOME = "/Users/me";
const ask = (more: Partial<ChatApproval>): ChatApproval => ({ id: "a", folder: FOLDER, home: HOME, ...more });

test("odd text is split out in place, a word before a character inside it", () => {
  const odd = [
    { text: "\u202e", label: "U+202E", note: "Right-to-left override (U+202E)" },
    { text: "g\u0456t", note: "Mixes Latin and Cyrillic letters" },
    { text: "\t", label: "TAB", note: "Tab" },
  ];
  const split = oddSplitter(odd);
  assert.deepEqual(
    split("a\u202eb g\u0456t.").map((r) => [r.text, r.odd?.label ?? r.odd?.note]),
    [["a", undefined], ["\u202e", "U+202E"], ["b ", undefined], ["g\u0456t", "Mixes Latin and Cyrillic letters"], [".", undefined]]
  );
  assert.deepEqual(split(""), []);
  assert.equal(hasHidden(odd), true);
  assert.deepEqual(lookalikes(odd), ["g\u0456t"]);
  assert.deepEqual(oddSplitter([{ text: "$", note: "x" }])("a$b").length, 3);
});

test("a path is never shown as nothing, and shortened only from its own folder", () => {
  const shown = (text: string) => approvalPath(text, FOLDER, HOME).shown;
  assert.equal(shown(`${FOLDER}/src/a.ts`), "src/a.ts");
  assert.equal(shown(`/private${FOLDER}/a.ts`), "a.ts");
  assert.equal(shown(`${FOLDER}-evil/a.ts`), `${FOLDER}-evil/a.ts`);
  assert.equal(shown("/Users/me/.zshrc"), "~/.zshrc");
  assert.equal(shown("/Users/meg/.zshrc"), "/Users/meg/.zshrc");
  assert.equal(shown("  "), '"  "');
  assert.deepEqual(approvalPath(`${FOLDER}/`, FOLDER), { text: `${FOLDER}/`, shown: "shop", isFolder: true });
});

test("the heading says what kind of thing is asked, not what it is asked of", () => {
  const label = (title: string, input: unknown) => headingOf({ title, input }).label;
  assert.equal(label("Bash: echo one", { command: "echo one\necho two" }), "Run a command");
  assert.equal(label("Edit: /a, /b", { file_path: "/a", files: ["/a", "/b"] }), "Edit");
  assert.equal(label("WebFetch: https://a.com/a/long/path/to…", { url: "https://a.com/a/long/path/to/it" }), "WebFetch");
  assert.equal(label("Delete: x", { note: "e", path: "x" }), "Delete");
  assert.deepEqual(headingOf({ title: "mcp__plugin_acme_linear__create_issue", input: { title: "Bug" } }), {
    label: "create issue",
    server: { name: "linear", own: false },
  });
  assert.equal(headingOf({ title: "mcp__qterm__wrap_up", input: {} }).server?.own, true);
  assert.equal(label("Explorer: mcp__linear__create_issue", {}), "Explorer: linear · create issue");
  assert.deepEqual(headingOf({ title: "Explorer: Run: ls", input: { command: "ls" } }), {
    label: "Explorer: Run a command",
    whose: "Explorer",
  });
});

test("a plain command is its own row with nothing behind it", () => {
  const d = describeApproval(ask({ toolName: "Bash", title: "Run: ls", input: { command: "ls" } }));
  assert.deepEqual([d.value?.text, d.hint, d.expandable, d.empty], ["ls", "", false, false]);
});

test("the closed row shows a long command's start and end, and says what it leaves out", () => {
  const d = describeApproval(
    ask({ toolName: "Bash", title: "Bash: cd /x", input: { command: "cd /x\nmake\nrm -rf y", description: "Build" } })
  );
  assert.deepEqual([d.value?.text, d.hint, d.hasMore], ["cd /x ⋯ rm -rf y", "3 lines", true]);
  assert.equal(d.command, "cd /x\nmake\nrm -rf y");
});

test("fields the app has no name for are counted and come last; harmless ones ask for no word", () => {
  const d = describeApproval(
    ask({
      toolName: "Bash",
      input: { Bypass: true, Wait: 5, command: "ls", cwd: FOLDER },
      unknown: ["Bypass"],
      harmless: ["Wait"],
    })
  );
  assert.equal(d.hint, "1 other field");
  assert.deepEqual(d.fields.map((f) => f.key), ["Wait", "cwd", "Bypass"]);
  assert.equal(d.fields[1].path?.isFolder, true);
  const quiet = describeApproval(ask({ toolName: "Bash", input: { command: "ls", Wait: 5 }, harmless: ["Wait"] }));
  assert.deepEqual([quiet.hint, quiet.hasMore, quiet.expandable], ["", false, true]);
});

test("each file change says what happens to which file", () => {
  const d = describeApproval(
    ask({
      toolName: "Edit",
      title: "Edit: a.ts",
      unknown: ["mode"],
      input: {
        file_path: `${FOLDER}/a.ts`,
        files: [`${FOLDER}/a.ts`, "/etc/hosts"],
        diffs: [
          { path: `${FOLDER}/a.ts`, kind: "update", diff: "--- a\n+++ b\n@@ -1 +1 @@\n---x\n+y" },
          { path: "/etc/hosts", kind: "delete", diff: "@@ -1 +0,0 @@\n-x", mode: "0777" },
          { path: `${FOLDER}/o.ts`, kind: "update", movePath: `${FOLDER}/n.ts`, diff: "" },
        ],
      },
    })
  );
  assert.deepEqual(
    d.files.map((f) => [f.verb, f.path?.shown, f.movedTo?.shown, f.added, f.removed]),
    [["Edit", "a.ts", undefined, 1, 1], ["Delete", "/etc/hosts", undefined, 0, 1], ["Move", "o.ts", "n.ts", 0, 0]]
  );
  assert.deepEqual(d.files[1].fields.map((f) => [f.key, f.unknown]), [["mode", true]]);
  assert.deepEqual([d.paths.length, d.fields.length, d.hint], [2, 0, "1 other field"]);
});

test("an edit shows only what it changes, a write its whole file, and a list in part is a field", () => {
  const edit = describeApproval(
    ask({ toolName: "Edit", input: { file_path: "/a", old_string: "a\nb", new_string: "a\nc", replace_all: true } })
  );
  assert.deepEqual(edit.files[0].rows, [" a", "-b", "+c"]);
  const write = describeApproval(ask({ toolName: "Write", input: { file_path: "/a", content: "x\n" } }));
  assert.deepEqual([write.files[0].verb, write.files[0].rows], ["Write", ["+x"]]);
  const odd = describeApproval(
    ask({ toolName: "Edit", input: { file_path: "/a", edits: [{ old_string: "a", new_string: "b" }, { insert: "c" }] } })
  );
  assert.deepEqual([odd.files.length, odd.fields.map((f) => f.key)], [0, ["edits"]]);
});

test("a changed setting is on the row, several are counted", () => {
  const theme = { name: "Theme", from: "Dark", to: "Light" };
  const one = describeApproval(ask({ title: "Change a setting", changes: [theme] }));
  assert.deepEqual([one.value?.text, one.hint, one.empty], ["Theme: Dark → Light", "", false]);
  const two = describeApproval(ask({ title: "Change 2 settings", changes: [theme, { ...theme, name: "Font" }] }));
  assert.deepEqual([two.value, two.hint, two.hasMore], [undefined, "2 changes", true]);
});

test("a request that doesn't say what it will do says so", () => {
  const empty = (more: Partial<ChatApproval>) => describeApproval(ask(more)).empty;
  assert.equal(empty({ toolName: "Bash", title: "Run a command", input: {} }), true);
  assert.equal(empty({ toolName: "Edit", input: { file_path: "/a" } }), true);
  assert.equal(empty({ toolName: "odd", input: {} }), true);
  assert.equal(empty({ toolName: "Read", input: { file_path: "/a" } }), false);
  assert.equal(empty({ toolName: "odd", input: {}, reason: "Because" }), false);
});

test("a reason that only repeats the request is left out", () => {
  const d = describeApproval(
    ask({ toolName: "Read", input: { file_path: "/etc/hosts" }, reason: "Outside the project\nPath: /etc/hosts" })
  );
  assert.equal(d.reason, "Outside the project");
});
