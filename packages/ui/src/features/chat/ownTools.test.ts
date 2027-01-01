import assert from "node:assert/strict";
import { test } from "node:test";
import { ownToolTarget, ownToolWords } from "./ownTools.ts";

test("one of the app's tools says what it did", () => {
  assert.equal(ownToolWords("archive_session", {}, false), "Archived session");
  assert.equal(ownToolWords("spawn_session", {}, true), "Starting a session");
  assert.equal(ownToolWords("list_worktrees", {}, false), "Checked worktrees");
  assert.equal(ownToolWords("pin_session", { pinned: false }, false), "Unpinned session");
  assert.equal(ownToolWords("manage_orchestrator", { action: "pause" }, true), "Pausing orchestrator");
  assert.equal(ownToolWords("ext_office_wave", {}, false), null);
});

test("and to what, by name", () => {
  const names = (id: string) => ({ s1: "Fix login", p1: "web" })[id];
  assert.equal(ownToolTarget({ input: { name: "Docs", sessionId: "s1" } }, names), "Docs");
  assert.equal(ownToolTarget({ input: { path: "/a/b/web" } }, names), "web");
  assert.equal(ownToolTarget({ input: { sessionId: "s1" } }, names), "Fix login");
  assert.equal(ownToolTarget({ input: { projectId: "gone" }, result: '{"removed":"old"}' }, names), "old");
  assert.equal(ownToolTarget({ input: {}, result: "done" }, names), "");
});
