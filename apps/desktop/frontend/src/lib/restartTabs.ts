import {
  collectSessionIds,
  findFirstLeaf,
  leaf,
  listLeaves,
  openTabInPane,
  pruneLayoutSessions,
} from "../store/splits.ts";
import type { SplitNode, TabState, UIState } from "../store/types.ts";
import { readDeviceNumber } from "./deviceStore.ts";
import { groupsFromSplit, type DrawerBeforeGroups } from "./terminalDrawerState.ts";
import { panelTabId, pruneTabStates, type DiffTab, type PanelTab, type ReviewTab } from "./panelTabs.ts";

// The open tabs and panels, carried across the restart that installs an
// update: the app comes back as it was left. Only that restart; opened by the
// user, it starts on its saved layout as always.

const KEPT = [
  "splitTree",
  "focusedPaneId",
  "focusedSessionId",
  "previewSessionId",
  "tabStates",
  "sidebarView",
  "gitPanel",
  "filesPanel",
  "terminalDrawerOpen",
  "terminalDrawerPaneId",
  "terminalDrawerLayouts",
] as const;

/** Where the panel's divider was while it had only the one. */
const OLD_SPLIT_RATIO_KEY = "qterm.terminalDrawerSplitRatio";

export type RestartTabs = Pick<UIState, (typeof KEPT)[number]>;

export function tabsToKeep(state: UIState): RestartTabs {
  const out: Record<string, unknown> = {};
  for (const key of KEPT) out[key] = state[key];
  return out as RestartTabs;
}

/** Before files, diffs and the review were tabs of the panes: a list of files, and one view over the panes. */
type KeptBeforePanelTabs = {
  openFileTabs?: { projectId: string | null; repoPath?: string; path: string; preview?: boolean; pinned?: boolean }[];
  editorOverlay?:
    | ({ kind: "file"; projectId: string | null; repoPath?: string; path: string } | DiffTab | ReviewTab)
    | null;
};

/** The tree with what an older version kept beside it as tabs of the focused pane. */
function withOlderTabs(tree: SplitNode | null, paneId: string | undefined, kept: KeptBeforePanelTabs) {
  const states: Record<string, TabState> = {};
  let next = tree;
  const add = (tab: PanelTab, state: TabState) => {
    const id = panelTabId(tab);
    states[id] = { ...states[id], ...state };
    if (!next) next = leaf(id);
    else next = openTabInPane(next, listLeaves(next).some((l) => l.id === paneId) ? paneId! : listLeaves(next)[0].id, id);
    return id;
  };
  const was = listLeaves(tree).find((l) => l.id === paneId)?.sessionId;
  for (const f of Array.isArray(kept.openFileTabs) ? kept.openFileTabs : []) {
    if (f?.path) add({ kind: "file", projectId: f.projectId || null, repoPath: f.repoPath, path: f.path }, { preview: f.preview, pinned: f.pinned });
  }
  if (kept.editorOverlay) add(kept.editorOverlay, {});
  // Files behind the session that was in front stay behind it.
  else if (was && next) next = openTabInPane(next, paneId!, was);
  return { tree: next, states };
}

/**
 * The state that puts kept tabs back, without anything that went away in
 * between. `live` holds the ids a tab may still point at. Null when there is
 * nothing to put back.
 */
export function restoredTabs(raw: string, live: ReadonlySet<string>): Partial<RestartTabs> | null {
  let kept: Partial<RestartTabs> & KeptBeforePanelTabs & DrawerBeforeGroups;
  try {
    kept = JSON.parse(raw) as typeof kept;
  } catch {
    return null;
  }
  if (!kept || typeof kept !== "object") return null;
  const has = (id: string | null | undefined): id is string => !!id && live.has(id);

  const pruned = pruneLayoutSessions(kept.splitTree ?? null, live);
  const prunedPanes = listLeaves(pruned);
  const focused = prunedPanes.find((p) => p.id === kept.focusedPaneId) ?? prunedPanes[0];
  const older = withOlderTabs(pruned, focused?.id, kept);
  const tree = older.tree;
  const pane = listLeaves(tree).find((p) => p.id === focused?.id) ?? findFirstLeaf(tree);
  const shown = collectSessionIds(tree);
  const groups = kept.terminalDrawerLayouts
    ? { terminalDrawerLayouts: kept.terminalDrawerLayouts, terminalDrawerPaneId: kept.terminalDrawerPaneId ?? null }
    : groupsFromSplit(kept, readDeviceNumber(OLD_SPLIT_RATIO_KEY, 0.5, 0.15, 0.85));
  const layouts: UIState["terminalDrawerLayouts"] = {};
  for (const [scope, layout] of Object.entries(groups.terminalDrawerLayouts)) {
    const left = pruneLayoutSessions(layout, live);
    // With every tab closed, they stay closed; with every shell gone, the scope starts over.
    if (left || layout === null) layouts[scope] = left;
  }
  const inFront = Object.values(layouts).flatMap(listLeaves).find((p) => p.id === groups.terminalDrawerPaneId);
  return {
    splitTree: tree,
    focusedPaneId: pane?.id ?? null,
    focusedSessionId: pane?.type === "leaf" ? pane.sessionId : null,
    previewSessionId: has(kept.previewSessionId) && shown.includes(kept.previewSessionId) ? kept.previewSessionId : null,
    tabStates: { ...pruneTabStates(kept.tabStates ?? {}, new Set(shown)), ...older.states },
    sidebarView: kept.sidebarView ?? "sessions",
    gitPanel: kept.gitPanel ?? null,
    filesPanel: kept.filesPanel ?? null,
    terminalDrawerOpen: !!kept.terminalDrawerOpen && !!inFront,
    terminalDrawerPaneId: inFront?.id ?? null,
    terminalDrawerLayouts: layouts,
  };
}
