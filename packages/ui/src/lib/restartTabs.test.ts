import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { SplitNode, UIState } from "../store/types.ts";
import { listLeaves } from "../store/splits.ts";
import { panelTabId } from "./panelTabs.ts";
import { restoredTabs, tabsToKeep } from "./restartTabs.ts";

const file = panelTabId({ kind: "file", projectId: "p", path: "a.go" });

const tree: SplitNode = {
  type: "split",
  id: "s",
  direction: "horizontal",
  sizes: [50, 50],
  children: [
    { type: "leaf", id: "p1", sessionId: "a", tabs: ["a", "b", file] },
    { type: "leaf", id: "p2", sessionId: "c", tabs: ["c"] },
  ],
} as SplitNode;

const panel: SplitNode = {
  type: "split",
  id: "ds",
  direction: "vertical",
  size: 0.4,
  children: [
    { type: "leaf", id: "d1", sessionId: "t1", tabs: ["t1"] },
    { type: "leaf", id: "d2", sessionId: "t2", tabs: ["t2"] },
  ],
};

const state = {
  splitTree: tree,
  focusedPaneId: "p2",
  focusedSessionId: "c",
  previewSessionId: "c",
  tabStates: { [file]: { pinned: true } },
  sidebarView: "files",
  gitPanel: null,
  filesPanel: { projectId: "p" },
  terminalDrawerOpen: true,
  terminalDrawerPaneId: "d1",
  terminalDrawerLayouts: { p: panel, q: null },
  theme: "dark",
} as unknown as UIState;

const kept = JSON.stringify(tabsToKeep(state));

describe("tabs across a restart", () => {
  it("come back as they were", () => {
    const got = restoredTabs(kept, new Set(["a", "b", "c", "t1", "t2", file]));
    assert.deepEqual(got?.splitTree, tree);
    assert.equal(got?.focusedPaneId, "p2");
    assert.equal(got?.focusedSessionId, "c");
    assert.equal(got?.previewSessionId, "c");
    assert.equal(got?.sidebarView, "files");
    assert.equal(got?.terminalDrawerOpen, true);
    assert.equal(got?.terminalDrawerPaneId, "d1");
    assert.deepEqual(got?.terminalDrawerLayouts, { p: panel, q: null });
    assert.deepEqual(got?.tabStates, { [file]: { pinned: true } });
    assert.equal("theme" in (got ?? {}), false);
  });

  it("leave out what went away in between", () => {
    const got = restoredTabs(kept, new Set(["a", "b", "t2"]));
    assert.equal(got?.focusedPaneId, "p1");
    assert.equal(got?.focusedSessionId, "a");
    assert.equal(got?.previewSessionId, null);
    assert.deepEqual(got?.tabStates, {});
    assert.equal(got?.terminalDrawerOpen, false);
    assert.deepEqual(got?.terminalDrawerLayouts, { p: panel.children[1], q: null });
  });

  it("take in the terminals an older version kept as one row with a split", () => {
    const before = {
      terminalDrawerOpen: true,
      terminalDrawerActiveId: "t1",
      terminalDrawerSplitId: "t2",
      terminalDrawerTabsByScope: { p: ["t3", "t1", "t2"], q: ["gone"] },
    };
    const got = restoredTabs(JSON.stringify(before), new Set(["t1", "t2", "t3"]));
    assert.equal(got?.terminalDrawerOpen, true);
    assert.deepEqual(Object.keys(got?.terminalDrawerLayouts ?? {}), ["p"]);
    assert.deepEqual(listLeaves(got?.terminalDrawerLayouts?.p ?? null).map((l) => l.tabs), [["t3", "t1"], ["t2"]]);
  });

  it("take in the files and the diff an older version kept beside the panes", () => {
    const before = {
      splitTree: tree,
      focusedPaneId: "p2",
      openFileTabs: [
        { id: "x", projectId: "p", path: "b.go", pinned: true },
        { id: "y", projectId: null, path: "/tmp/n.md", preview: true },
      ],
      editorOverlay: null as unknown,
    };
    const b = panelTabId({ kind: "file", projectId: "p", path: "b.go" });
    const n = panelTabId({ kind: "file", projectId: null, path: "/tmp/n.md" });
    const live = new Set(["a", "b", "c"]);
    const behind = restoredTabs(JSON.stringify(before), live);
    assert.deepEqual(listLeaves(behind!.splitTree!)[1].tabs, ["c", b, n]);
    assert.equal(behind?.focusedSessionId, "c");
    assert.equal(behind?.tabStates?.[b].pinned, true);
    assert.equal(behind?.tabStates?.[n].preview, true);

    before.editorOverlay = { kind: "diff", projectId: "p", path: "b.go", staged: true };
    const inFront = restoredTabs(JSON.stringify(before), live);
    const diff = panelTabId({ kind: "diff", projectId: "p", path: "b.go", staged: true });
    assert.equal(inFront?.focusedSessionId, diff);
    const alone = restoredTabs(JSON.stringify(before), new Set());
    assert.deepEqual(listLeaves(alone!.splitTree!)[0].tabs, [b, n, diff]);
  });

  it("are nothing when there is no record", () => {
    assert.equal(restoredTabs("", new Set()), null);
    assert.equal(restoredTabs("null", new Set()), null);
  });
});
