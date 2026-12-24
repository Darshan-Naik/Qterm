import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SplitNode, UIState } from "../store/types.ts";
import { restoredTabs, tabsToKeep } from "./restartTabs.ts";

const tree: SplitNode = {
  type: "split",
  id: "s",
  direction: "horizontal",
  sizes: [50, 50],
  children: [
    { type: "leaf", id: "p1", sessionId: "a", tabs: ["a", "b"] },
    { type: "leaf", id: "p2", sessionId: "c", tabs: ["c"] },
  ],
} as SplitNode;

const state = {
  splitTree: tree,
  focusedPaneId: "p2",
  focusedSessionId: "c",
  previewSessionId: "c",
  openFileTabs: [{ id: "f", projectId: "p", path: "a.go", dirty: true, pinned: true }],
  editorOverlay: null,
  sidebarView: "files",
  gitPanel: null,
  filesPanel: { projectId: "p" },
  browserPanel: null,
  terminalDrawerOpen: true,
  terminalDrawerActiveId: "t1",
  terminalDrawerSplitId: "t2",
  terminalDrawerTabsByScope: { p: ["t1", "t2"], q: ["t2"] },
  theme: "dark",
} as unknown as UIState;

const kept = JSON.stringify(tabsToKeep(state));

describe("tabs across a restart", () => {
  it("come back as they were", () => {
    const got = restoredTabs(kept, new Set(["a", "b", "c", "t1", "t2"]));
    assert.deepEqual(got?.splitTree, tree);
    assert.equal(got?.focusedPaneId, "p2");
    assert.equal(got?.focusedSessionId, "c");
    assert.equal(got?.previewSessionId, "c");
    assert.equal(got?.sidebarView, "files");
    assert.equal(got?.terminalDrawerOpen, true);
    assert.deepEqual(got?.openFileTabs, [{ id: "f", projectId: "p", path: "a.go", pinned: true }]);
    assert.equal("theme" in (got ?? {}), false);
  });

  it("leave out what went away in between", () => {
    const got = restoredTabs(kept, new Set(["a", "b", "t2"]));
    assert.equal(got?.focusedPaneId, "p1");
    assert.equal(got?.focusedSessionId, "a");
    assert.equal(got?.previewSessionId, null);
    assert.equal(got?.terminalDrawerOpen, false);
    assert.deepEqual(got?.terminalDrawerTabsByScope, { p: ["t2"], q: ["t2"] });
  });

  it("are nothing when there is no record", () => {
    assert.equal(restoredTabs("", new Set()), null);
    assert.equal(restoredTabs("null", new Set()), null);
  });
});
