import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leaf, leafTabs } from "../store/splits.ts";
import type { SplitNode } from "../store/types.ts";
import {
  isPanelTab,
  livePanelTabs,
  panelTabId,
  panelTabTitle,
  parsePanelTab,
  previewTabOf,
  pruneTabStates,
  replaceTabId,
  type PanelTab,
} from "./panelTabs.ts";
import { isWorkspaceTab, orchestratorTabId, parseWorkspaceTab, tabProjectId } from "./workspaceTabs.ts";

const file = (path: string, projectId: string | null = "p"): PanelTab => ({ kind: "file", projectId, path });

describe("panel tab ids", () => {
  it("say all of what a tab shows", () => {
    const tabs: PanelTab[] = [
      file("src/a b&c=d.ts"),
      { kind: "file", projectId: null, path: "/tmp/ü.md" },
      { kind: "file", projectId: "p", repoPath: "/w/tree", path: "a.ts" },
      { kind: "diff", projectId: "p", path: "a.ts", staged: true },
      { kind: "diff", projectId: "", repoPath: "/r", path: "a.ts", staged: false, commit: "abc", oldPath: "b.ts", base: "HEAD" },
      { kind: "review", projectId: "p", repoPath: "/w/tree" },
      { kind: "pull-request", projectId: "p", repoPath: "/r", number: 12 },
      { kind: "pull-request", projectId: "p", repoPath: "/r" },
    ];
    for (const tab of tabs) {
      // Unset fields aren't kept as undefined ones on the way in.
      assert.deepEqual(JSON.parse(JSON.stringify(parsePanelTab(panelTabId(tab)))), JSON.parse(JSON.stringify(tab)));
    }
    assert.equal(new Set(tabs.map(panelTabId)).size, tabs.length);
  });

  it("are never a session's or another tab's", () => {
    for (const id of ["3f2c-session", "qterm-new-chat", orchestratorTabId("o"), "", null, "qterm-file:", "qterm-diff:path=a"]) {
      assert.equal(isPanelTab(id), false, String(id));
    }
    const id = panelTabId(file("a.ts"));
    assert.equal(isWorkspaceTab(id), true);
    assert.equal(parseWorkspaceTab(id), null);
  });

  it("know their project", () => {
    assert.equal(tabProjectId(panelTabId(file("a.ts")), [], {}), "p");
    assert.equal(tabProjectId(panelTabId(file("/a.ts", null)), [], {}), undefined);
  });

  it("name the worktree a review is of, when it is one", () => {
    const review: PanelTab = { kind: "review", projectId: "p", repoPath: "/w/fix-login" };
    assert.equal(panelTabTitle(review, "/code/app"), "Review · fix-login");
    assert.equal(panelTabTitle(review, "/w/fix-login"), "Review");
  });
});

describe("previewTabOf", () => {
  const a = panelTabId(file("a.ts"));
  const b = panelTabId(file("b.ts"));
  const diff = panelTabId({ kind: "diff", projectId: "p", path: "a.ts", staged: false });

  it("finds the one of the same kind only being looked at", () => {
    const states = { [a]: {}, [b]: { preview: true }, [diff]: { preview: true } };
    assert.equal(previewTabOf("file", [a, diff, b], states), b);
    assert.equal(previewTabOf("diff", [a, diff, b], states), diff);
    assert.equal(previewTabOf("review", [a, diff, b], states), null);
  });

  it("leaves a pinned one alone", () => {
    assert.equal(previewTabOf("file", [a], { [a]: { preview: true, pinned: true } }), null);
  });
});

it("a restored layout keeps tabs of projects still there, and files of none", () => {
  const own = panelTabId(file("a.ts"));
  const gone = panelTabId(file("a.ts", "gone"));
  const loose = panelTabId(file("/tmp/a.ts", null));
  const ownBrowser = panelTabId({ kind: "browser", projectId: "p", tabId: "t1" });
  const goneBrowser = panelTabId({ kind: "browser", projectId: "gone", tabId: "t2" });
  assert.deepEqual(
    livePanelTabs([own, gone, loose, ownBrowser, goneBrowser, "session"], new Set(["p"])),
    [own, loose, ownBrowser]
  );
});

it("pruneTabStates forgets closed tabs, and changes nothing when none are", () => {
  const states = { a: { pinned: true }, b: {} };
  assert.equal(pruneTabStates(states, new Set(["a", "b"])), states);
  assert.deepEqual(pruneTabStates(states, new Set(["a"])), { a: { pinned: true } });
});

it("replaceTabId keeps a renamed file's place and focus", () => {
  const tree: SplitNode = {
    type: "split",
    id: "s",
    direction: "horizontal",
    size: 0.5,
    children: [leaf("a", ["a", "x", "b"]), leaf("x2", ["x2"])],
  };
  const next = replaceTabId(replaceTabId(tree, "x", "y"), "a", "z") as Extract<SplitNode, { type: "split" }>;
  const first = next.children[0] as ReturnType<typeof leaf>;
  assert.deepEqual(leafTabs(first), ["z", "y", "b"]);
  assert.equal(first.sessionId, "z");
  assert.equal(next.children[1], tree.children[1]);
});
