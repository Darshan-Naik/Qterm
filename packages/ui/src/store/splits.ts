import type { SplitLeaf, SplitNode } from "./types.ts";

/** Ordered unique tab list for a leaf, always containing its active sessionId. */
export function leafTabs(node: SplitLeaf): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  if (Array.isArray(node.tabs)) {
    for (const id of node.tabs) {
      if (id && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }
  if (node.sessionId && !seen.has(node.sessionId)) {
    out.push(node.sessionId);
  }
  return out;
}

export function leaf(sessionId: string, tabs?: string[]): SplitLeaf {
  const base: SplitLeaf = { type: "leaf", id: crypto.randomUUID(), sessionId, tabs };
  const normalized = leafTabs(base);
  return { ...base, tabs: normalized };
}

export function collectSessionIds(node: SplitNode | null): string[] {
  if (!node) return [];
  if (node.type === "leaf") return leafTabs(node);
  return [...collectSessionIds(node.children[0]), ...collectSessionIds(node.children[1])];
}

export function findFirstLeaf(node: SplitNode | null): SplitNode | null {
  if (!node) return null;
  if (node.type === "leaf") return node;
  return findFirstLeaf(node.children[0]);
}

/**
 * The pane a page with room for one shows: the one being worked in, the one shown
 * before while that is somewhere else (the terminals below), else the first.
 */
export function leafInFront(tree: SplitNode | null, focusedPaneId: string | null, before: string | null): SplitLeaf | null {
  const leaves = listLeaves(tree);
  const at = (id: string | null) => leaves.find((l) => l.id === id);
  return at(focusedPaneId) ?? at(before) ?? leaves[0] ?? null;
}

export function findLeafBySession(node: SplitNode | null, sessionId: string): SplitLeaf | null {
  if (!node) return null;
  if (node.type === "leaf") return leafTabs(node).includes(sessionId) ? node : null;
  return (
    findLeafBySession(node.children[0], sessionId) || findLeafBySession(node.children[1], sessionId)
  );
}

/**
 * Activate `sessionId` inside `paneId`. If it is already in that pane's tabs,
 * just switch to it; otherwise append it as a new tab.
 */
export function activateTabInPane(node: SplitNode, paneId: string, sessionId: string): SplitNode {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const tabs = leafTabs(node);
    const nextTabs = tabs.includes(sessionId) ? tabs : [...tabs, sessionId];
    return { ...node, sessionId, tabs: nextTabs };
  }
  return {
    ...node,
    children: [
      activateTabInPane(node.children[0], paneId, sessionId),
      activateTabInPane(node.children[1], paneId, sessionId),
    ],
  };
}

/**
 * Open `sessionId` as a tab in `paneId`. When `replaceSessionId` is provided
 * and present in `paneId` (the preview tab slot), replace it in place;
 * otherwise append `sessionId` as a new tab without disturbing existing tabs.
 */
export function openTabInPane(
  node: SplitNode,
  paneId: string,
  sessionId: string,
  replaceSessionId?: string | null
): SplitNode {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const tabs = leafTabs(node);
    if (tabs.includes(sessionId)) {
      return { ...node, sessionId, tabs };
    }
    if (replaceSessionId && replaceSessionId !== sessionId) {
      const idx = tabs.indexOf(replaceSessionId);
      if (idx >= 0) {
        const nextTabs = tabs.slice();
        nextTabs[idx] = sessionId;
        return { ...node, sessionId, tabs: nextTabs };
      }
    }
    return { ...node, sessionId, tabs: [...tabs, sessionId] };
  }
  return {
    ...node,
    children: [
      openTabInPane(node.children[0], paneId, sessionId, replaceSessionId),
      openTabInPane(node.children[1], paneId, sessionId, replaceSessionId),
    ],
  };
}

/** Adds `sessionId` as the last tab of `paneId`, behind the one in front. */
export function addTabBehind(node: SplitNode, paneId: string, sessionId: string): SplitNode {
  if (node.type === "leaf") {
    const tabs = leafTabs(node);
    return node.id !== paneId || tabs.includes(sessionId) ? node : { ...node, tabs: [...tabs, sessionId] };
  }
  return {
    ...node,
    children: [
      addTabBehind(node.children[0], paneId, sessionId),
      addTabBehind(node.children[1], paneId, sessionId),
    ],
  };
}

/** Move or insert `sessionId` before or after `targetId` inside `paneId`, activating it. */
export function moveTabInPane(
  node: SplitNode,
  paneId: string,
  sessionId: string,
  targetId: string,
  place: "before" | "after"
): SplitNode {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const without = leafTabs(node).filter((id) => id !== sessionId);
    const idx = without.indexOf(targetId);
    const insertAt = idx < 0 ? without.length : place === "before" ? idx : idx + 1;
    const nextTabs = without.slice();
    nextTabs.splice(insertAt, 0, sessionId);
    return { ...node, sessionId, tabs: nextTabs };
  }
  return {
    ...node,
    children: [
      moveTabInPane(node.children[0], paneId, sessionId, targetId, place),
      moveTabInPane(node.children[1], paneId, sessionId, targetId, place),
    ],
  };
}

/** Replace the active tab of a pane in place (legacy single-tab helper). */
export function replaceLeafSession(node: SplitNode, paneId: string, sessionId: string): SplitNode {
  return openTabInPane(node, paneId, sessionId, undefined);
}

/** Remove one tab from `paneId`; collapses the pane only if it had no other tabs. */
export function removeTabFromPane(
  node: SplitNode,
  paneId: string,
  sessionId: string
): SplitNode | null {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const tabs = leafTabs(node);
    const idx = tabs.indexOf(sessionId);
    if (idx < 0) return node;
    const nextTabs = tabs.filter((id) => id !== sessionId);
    if (nextTabs.length === 0) return null;
    const nextActive =
      node.sessionId === sessionId
        ? nextTabs[Math.min(idx, nextTabs.length - 1)]
        : node.sessionId;
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  const left = removeTabFromPane(node.children[0], paneId, sessionId);
  const right = removeTabFromPane(node.children[1], paneId, sessionId);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

/** Remove `sessionId` from whichever pane holds it; collapses empty leaves. */
export function removeSessionFromTree(node: SplitNode, sessionId: string): SplitNode | null {
  if (node.type === "leaf") {
    const tabs = leafTabs(node);
    const idx = tabs.indexOf(sessionId);
    if (idx < 0) return node;
    const nextTabs = tabs.filter((id) => id !== sessionId);
    if (nextTabs.length === 0) return null;
    const nextActive =
      node.sessionId === sessionId
        ? nextTabs[Math.min(idx, nextTabs.length - 1)]
        : node.sessionId;
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  const left = removeSessionFromTree(node.children[0], sessionId);
  const right = removeSessionFromTree(node.children[1], sessionId);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

/** Close every unpinned tab in `paneId` except `keepSessionId`. */
export function removeOtherTabsInPane(
  node: SplitNode,
  paneId: string,
  keepSessionId: string,
  pinnedIds?: ReadonlySet<string>
): SplitNode {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const tabs = leafTabs(node);
    const nextTabs = tabs.filter((id) => id === keepSessionId || pinnedIds?.has(id));
    if (nextTabs.length === 0) return node;
    const nextActive = nextTabs.includes(keepSessionId) ? keepSessionId : nextTabs[0];
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  return {
    ...node,
    children: [
      removeOtherTabsInPane(node.children[0], paneId, keepSessionId, pinnedIds),
      removeOtherTabsInPane(node.children[1], paneId, keepSessionId, pinnedIds),
    ],
  };
}

/** Close unpinned tabs strictly to the right of `sessionId` in visual (pinned-first) order. */
export function removeTabsToRightInPane(
  node: SplitNode,
  paneId: string,
  sessionId: string,
  pinnedIds?: ReadonlySet<string>
): SplitNode {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const tabs = leafTabs(node);
    const visual = pinnedIds
      ? [...tabs.filter((id) => pinnedIds.has(id)), ...tabs.filter((id) => !pinnedIds.has(id))]
      : tabs;
    const visualIdx = visual.indexOf(sessionId);
    if (visualIdx < 0) return node;
    const toRemove = new Set(
      visual.slice(visualIdx + 1).filter((id) => !pinnedIds?.has(id))
    );
    const nextTabs = tabs.filter((id) => !toRemove.has(id));
    const nextActive = nextTabs.includes(node.sessionId) ? node.sessionId : sessionId;
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  return {
    ...node,
    children: [
      removeTabsToRightInPane(node.children[0], paneId, sessionId, pinnedIds),
      removeTabsToRightInPane(node.children[1], paneId, sessionId, pinnedIds),
    ],
  };
}

/** Close every unpinned tab in `paneId`; collapses the pane if none remain. */
export function removeUnpinnedTabsInPane(
  node: SplitNode,
  paneId: string,
  pinnedIds?: ReadonlySet<string>
): SplitNode | null {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    const tabs = leafTabs(node);
    const nextTabs = pinnedIds ? tabs.filter((id) => pinnedIds.has(id)) : [];
    if (nextTabs.length === 0) return null;
    const nextActive = nextTabs.includes(node.sessionId) ? node.sessionId : nextTabs[0];
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  const left = removeUnpinnedTabsInPane(node.children[0], paneId, pinnedIds);
  const right = removeUnpinnedTabsInPane(node.children[1], paneId, pinnedIds);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

/** Close every unpinned tab across the entire split tree; collapses empty panes. */
export function removeAllUnpinnedTabsInTree(
  node: SplitNode,
  pinnedIds?: ReadonlySet<string>
): SplitNode | null {
  if (node.type === "leaf") {
    const tabs = leafTabs(node);
    const nextTabs = pinnedIds ? tabs.filter((id) => pinnedIds.has(id)) : [];
    if (nextTabs.length === 0) return null;
    const nextActive = nextTabs.includes(node.sessionId) ? node.sessionId : nextTabs[0];
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  const left = removeAllUnpinnedTabsInTree(node.children[0], pinnedIds);
  const right = removeAllUnpinnedTabsInTree(node.children[1], pinnedIds);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

/** Strip vanished sessions from a persisted layout while keeping surviving tabs and splits. */
export function pruneLayoutSessions(
  node: SplitNode | null,
  validIds: ReadonlySet<string>
): SplitNode | null {
  if (!node || !node.type) return null;
  if (node.type === "leaf") {
    const nextTabs = leafTabs(node).filter((id) => validIds.has(id));
    if (nextTabs.length === 0) return null;
    const nextActive = nextTabs.includes(node.sessionId) ? node.sessionId : nextTabs[0];
    return { ...node, sessionId: nextActive, tabs: nextTabs };
  }
  if (!Array.isArray(node.children) || node.children.length < 2) return null;
  const left = pruneLayoutSessions(node.children[0], validIds);
  const right = pruneLayoutSessions(node.children[1], validIds);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

export function splitPane(
  node: SplitNode,
  paneId: string,
  direction: "horizontal" | "vertical",
  newSessionId: string,
  place: "before" | "after" = "after",
  neu: SplitLeaf = leaf(newSessionId)
): SplitNode {
  if (node.type === "leaf") {
    if (node.id !== paneId) return node;
    return {
      type: "split",
      id: crypto.randomUUID(),
      direction,
      size: 0.5,
      children: place === "before" ? [neu, node] : [node, neu],
    };
  }
  return {
    ...node,
    children: [
      splitPane(node.children[0], paneId, direction, newSessionId, place, neu),
      splitPane(node.children[1], paneId, direction, newSessionId, place, neu),
    ],
  };
}

export function removePane(node: SplitNode, paneId: string): SplitNode | null {
  if (node.type === "leaf") {
    return node.id === paneId ? null : node;
  }
  const left = removePane(node.children[0], paneId);
  const right = removePane(node.children[1], paneId);
  if (!left) return right;
  if (!right) return left;
  return { ...node, children: [left, right] };
}

export function listLeaves(node: SplitNode | null): SplitLeaf[] {
  if (!node) return [];
  if (node.type === "leaf") return [node];
  return [...listLeaves(node.children[0]), ...listLeaves(node.children[1])];
}

export function setSplitSize(node: SplitNode, splitId: string, size: number): SplitNode {
  if (node.type === "leaf") return node;
  if (node.id === splitId) return { ...node, size };
  return {
    ...node,
    children: [setSplitSize(node.children[0], splitId, size), setSplitSize(node.children[1], splitId, size)],
  };
}

function splitSize(node: SplitNode, splitId: string): number | null {
  if (node.type === "leaf") return null;
  if (node.id === splitId) return node.size;
  return splitSize(node.children[0], splitId) ?? splitSize(node.children[1], splitId);
}

/** Moves a divider by a share of its split, leaving both sides some room. */
export function resizeSplit(node: SplitNode, splitId: string, delta: number): SplitNode {
  const size = splitSize(node, splitId);
  return size === null ? node : setSplitSize(node, splitId, Math.min(0.85, Math.max(0.15, size + delta)));
}

export type DropEdge = "left" | "right" | "top" | "bottom" | "center";

/**
 * A tab, from anywhere in the tree or outside it, put down on a pane: one of its
 * tabs in the middle, a pane of its own beside it at an edge. Null when the pane is gone.
 */
export function dropTabOnPane(
  tree: SplitNode,
  paneId: string,
  tabId: string,
  edge: DropEdge,
  created: SplitLeaf = leaf(tabId)
): SplitNode | null {
  const target = listLeaves(tree).find((l) => l.id === paneId);
  if (!target) return null;
  const tabs = leafTabs(target);
  if (edge === "center") {
    const rest = tabs.includes(tabId) ? tree : removeSessionFromTree(tree, tabId);
    return rest && openTabInPane(rest, paneId, tabId);
  }
  // The only tab of the pane it is put down on has nothing to split from.
  if (tabs.every((id) => id === tabId)) return tree;
  const rest = removeSessionFromTree(tree, tabId);
  const direction = edge === "left" || edge === "right" ? "horizontal" : "vertical";
  const place = edge === "left" || edge === "top" ? "before" : "after";
  return rest && splitPane(rest, paneId, direction, tabId, place, created);
}

/** A tab put down on one side of another, in its own pane or a different one. Null when that one is gone. */
export function dropTabBeside(
  tree: SplitNode,
  tabId: string,
  targetId: string,
  place: "before" | "after"
): SplitNode | null {
  const target = findLeafBySession(tree, targetId);
  if (!target || tabId === targetId) return null;
  const rest = leafTabs(target).includes(tabId) ? tree : removeSessionFromTree(tree, tabId);
  return rest && moveTabInPane(rest, target.id, tabId, targetId, place);
}
