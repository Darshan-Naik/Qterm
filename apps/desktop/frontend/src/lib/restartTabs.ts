import {
  collectSessionIds,
  findFirstLeaf,
  leaf,
  listLeaves,
  openTabInPane,
  pruneLayoutSessions,
} from "../store/splits.ts";
import type { SplitNode, TabState, UIState } from "../store/types.ts";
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
  "browserPanel",
  "terminalDrawerOpen",
  "terminalDrawerActiveId",
  "terminalDrawerSplitId",
  "terminalDrawerTabsByScope",
] as const;

export type RestartTabs = Pick<UIState, (typeof KEPT)[number]>;

export function tabsToKeep(state: UIState): RestartTabs {
  const out: Record<string, unknown> = {};
  for (const key of KEPT) out[key] = state[key];
  // An editor's text lives in its page, which is going.
  out.tabStates = Object.fromEntries(
    Object.entries(state.tabStates).map(([id, { dirty: _dirty, ...tab }]) => [id, tab])
  );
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
  let kept: Partial<RestartTabs> & KeptBeforePanelTabs;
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
  const drawer: Record<string, string[]> = {};
  for (const [scope, ids] of Object.entries(kept.terminalDrawerTabsByScope ?? {})) {
    const left = ids.filter((id) => live.has(id));
    if (left.length) drawer[scope] = left;
  }
  return {
    splitTree: tree,
    focusedPaneId: pane?.id ?? null,
    focusedSessionId: pane?.type === "leaf" ? pane.sessionId : null,
    previewSessionId: has(kept.previewSessionId) && shown.includes(kept.previewSessionId) ? kept.previewSessionId : null,
    tabStates: { ...pruneTabStates(kept.tabStates ?? {}, new Set(shown)), ...older.states },
    sidebarView: kept.sidebarView ?? "sessions",
    gitPanel: kept.gitPanel ?? null,
    filesPanel: kept.filesPanel ?? null,
    browserPanel: kept.browserPanel ?? null,
    terminalDrawerOpen: !!kept.terminalDrawerOpen && has(kept.terminalDrawerActiveId),
    terminalDrawerActiveId: has(kept.terminalDrawerActiveId) ? kept.terminalDrawerActiveId : null,
    terminalDrawerSplitId: has(kept.terminalDrawerSplitId) ? kept.terminalDrawerSplitId : null,
    terminalDrawerTabsByScope: drawer,
  };
}
