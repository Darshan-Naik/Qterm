import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addTabBehind,
  activateTabInPane,
  collectSessionIds,
  dropTabBeside,
  dropTabOnPane,
  findLeafBySession,
  leaf,
  leafInFront,
  leafTabs,
  listLeaves,
  moveTabInPane,
  openTabInPane,
  pruneLayoutSessions,
  removeOtherTabsInPane,
  removeSessionFromTree,
  removeTabFromPane,
  removeTabsToRightInPane,
  removeUnpinnedTabsInPane,
  resizeSplit,
  splitPane,
} from "./splits.ts";

describe("multi-tab split tree helpers", () => {
  it("opens new tabs without replacing existing tabs unless preview slot matches", () => {
    const l = leaf("s1");
    const withSecond = openTabInPane(l, l.id, "s2");
    assert.deepEqual(collectSessionIds(withSecond), ["s1", "s2"]);
    assert.equal(withSecond.type === "leaf" ? withSecond.sessionId : "", "s2");

    // Replacing a preview tab replaces only that slot in place.
    const replacedPreview = openTabInPane(withSecond, l.id, "s3", "s2");
    assert.deepEqual(collectSessionIds(replacedPreview), ["s1", "s3"]);
    assert.equal(replacedPreview.type === "leaf" ? replacedPreview.sessionId : "", "s3");

    // Opening a session already in the pane simply activates it.
    const activated = activateTabInPane(replacedPreview, l.id, "s1");
    assert.deepEqual(collectSessionIds(activated), ["s1", "s3"]);
    assert.equal(activated.type === "leaf" ? activated.sessionId : "", "s1");
    assert.equal(findLeafBySession(activated, "s3")?.id, l.id);
  });

  it("removes a single tab and only collapses the pane when empty", () => {
    const l = leaf("s1", ["s1", "s2", "s3"]);
    const afterMiddle = removeTabFromPane(l, l.id, "s2");
    assert.ok(afterMiddle && afterMiddle.type === "leaf");
    assert.deepEqual(leafTabs(afterMiddle), ["s1", "s3"]);
    assert.equal(afterMiddle.sessionId, "s1");

    const afterActive = removeTabFromPane(afterMiddle, l.id, "s1");
    assert.ok(afterActive && afterActive.type === "leaf");
    assert.deepEqual(leafTabs(afterActive), ["s3"]);
    assert.equal(afterActive.sessionId, "s3");

    const afterLast = removeTabFromPane(afterActive, l.id, "s3");
    assert.equal(afterLast, null);
  });

  it("keeps pinned tabs during bulk close operations", () => {
    const l = leaf("s2", ["s1", "s2", "s3", "s4"]);
    const pinned = new Set(["s4"]);

    const others = removeOtherTabsInPane(l, l.id, "s2", pinned);
    assert.deepEqual(collectSessionIds(others), ["s2", "s4"]);

    const right = removeTabsToRightInPane(l, l.id, "s2", pinned);
    assert.deepEqual(collectSessionIds(right), ["s1", "s2", "s4"]);

    const unpinned = removeUnpinnedTabsInPane(l, l.id, pinned);
    assert.deepEqual(collectSessionIds(unpinned), ["s4"]);
  });

  it("prunes dead sessions from persisted multi-tab splits without dropping live tabs", () => {
    const base = openTabInPane(leaf("s1"), "x", "s2");
    const l = leaf("s1", ["s1", "dead-1", "s2"]);
    const split = splitPane(l, l.id, "horizontal", "dead-2");
    assert.ok(base);
    const pruned = pruneLayoutSessions(split, new Set(["s2"]));
    assert.ok(pruned && pruned.type === "leaf");
    assert.deepEqual(leafTabs(pruned), ["s2"]);
    assert.equal(pruned.sessionId, "s2");

    const removed = removeSessionFromTree(split, "s1");
    assert.ok(removed && removed.type === "split");
    assert.deepEqual(collectSessionIds(removed), ["dead-1", "s2", "dead-2"]);
  });

  it("reorders and inserts tabs before or after a target tab in a pane", () => {
    const l = leaf("s1", ["s1", "s2", "s3"]);
    const movedBefore = moveTabInPane(l, l.id, "s3", "s1", "before");
    assert.ok(movedBefore.type === "leaf");
    assert.deepEqual(leafTabs(movedBefore), ["s3", "s1", "s2"]);
    assert.equal(movedBefore.sessionId, "s3");

    const movedAfter = moveTabInPane(movedBefore, l.id, "s3", "s2", "after");
    assert.ok(movedAfter.type === "leaf");
    assert.deepEqual(leafTabs(movedAfter), ["s1", "s2", "s3"]);

    const inserted = moveTabInPane(movedAfter, l.id, "s4", "s2", "before");
    assert.ok(inserted.type === "leaf");
    assert.deepEqual(leafTabs(inserted), ["s1", "s4", "s2", "s3"]);
    assert.equal(inserted.sessionId, "s4");
  });

  it("adds a tab behind the one in front, once, in its pane only", () => {
    const l = leaf("s1");
    const split = splitPane(l, l.id, "horizontal", "s2", "after");
    const next = addTabBehind(split, l.id, "page");
    const left = findLeafBySession(next, "page")!;
    assert.equal(left.id, l.id);
    assert.equal(left.sessionId, "s1");
    assert.deepEqual(left.tabs, ["s1", "page"]);
    assert.deepEqual(addTabBehind(next, l.id, "page"), next);
  });
});

describe("putting a tab down", () => {
  const shape = (tree: ReturnType<typeof dropTabOnPane>) => listLeaves(tree).map((p) => leafTabs(p));

  it("on an edge gives it a pane there, and leaves the others as they are", () => {
    const a = leaf("a", ["a", "b"]);
    const right = dropTabOnPane(a, a.id, "b", "right")!;
    assert.deepEqual(shape(right), [["a"], ["b"]]);
    assert.equal(right.type === "split" && right.direction, "horizontal");
    const b = findLeafBySession(right, "b")!;
    // From outside the tree, above the second one.
    const nested = dropTabOnPane(right, b.id, "c", "top")!;
    assert.deepEqual(shape(nested), [["a"], ["c"], ["b"]]);
    assert.deepEqual([findLeafBySession(nested, "a")?.id, findLeafBySession(nested, "b")?.id], [a.id, b.id]);
  });

  it("in the middle makes it a tab, and the pane it left gives its room away", () => {
    const a = leaf("a");
    const split = dropTabOnPane(a, a.id, "b", "bottom")!;
    const back = dropTabOnPane(split, a.id, "b", "center")!;
    assert.deepEqual(back, { ...a, sessionId: "b", tabs: ["a", "b"] });
  });

  it("does nothing with the only tab of the pane itself, or a pane that is gone", () => {
    const a = leaf("a");
    assert.equal(dropTabOnPane(a, a.id, "a", "left"), a);
    assert.equal(dropTabOnPane(a, "gone", "b", "left"), null);
    assert.equal(dropTabBeside(a, "b", "gone", "after"), null);
  });

  it("beside another goes to that one's pane", () => {
    const a = leaf("a", ["a", "x"]);
    const split = dropTabOnPane(a, a.id, "b", "right")!;
    assert.deepEqual(shape(dropTabBeside(split, "b", "x", "before")), [["a", "b", "x"]]);
    assert.deepEqual(shape(dropTabBeside(split, "x", "a", "before")), [["x", "a"], ["b"]]);
  });

  it("keeps room on both sides of a divider", () => {
    const a = leaf("a");
    const split = dropTabOnPane(a, a.id, "b", "right")!;
    const size = (tree: typeof split) => (tree.type === "split" ? tree.size : null);
    assert.equal(size(resizeSplit(split, split.id, 0.1)), 0.6);
    assert.equal(size(resizeSplit(split, split.id, 5)), 0.85);
    assert.equal(resizeSplit(split, "gone", 0.1), split);
  });
});

describe("the one pane a phone shows", () => {
  const a = leaf("s1");
  const both = splitPane(a, a.id, "horizontal", "s2");
  const [first, second] = listLeaves(both);

  it("is the one worked in, and the tree stays split", () => {
    assert.equal(leafInFront(both, second.id, null)?.sessionId, "s2");
    assert.equal(leafInFront(both, first.id, second.id)?.sessionId, "s1");
    assert.equal(listLeaves(both).length, 2);
  });

  it("stays while the terminals have the focus, and is the first when nothing says", () => {
    assert.equal(leafInFront(both, "drawer:1", second.id)?.sessionId, "s2");
    assert.equal(leafInFront(both, null, "gone")?.sessionId, "s1");
    assert.equal(leafInFront(null, null, null), null);
  });
});
