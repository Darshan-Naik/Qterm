import { collectSessionIds, findFirstLeaf, listLeaves, pruneLayoutSessions } from "../store/splits.ts";
import type { UIState } from "../store/types.ts";

// The open tabs and panels, carried across the restart that installs an
// update: the app comes back as it was left. Only that restart; opened by the
// user, it starts on its saved layout as always.

const KEPT = [
  "splitTree",
  "focusedPaneId",
  "focusedSessionId",
  "previewSessionId",
  "openFileTabs",
  "editorOverlay",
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
  out.openFileTabs = state.openFileTabs.map(({ dirty: _dirty, ...tab }) => tab);
  return out as RestartTabs;
}

/**
 * The state that puts kept tabs back, without anything that went away in
 * between. `live` holds the ids a tab may still point at. Null when there is
 * nothing to put back.
 */
export function restoredTabs(raw: string, live: ReadonlySet<string>): Partial<RestartTabs> | null {
  let kept: Partial<RestartTabs>;
  try {
    kept = JSON.parse(raw) as Partial<RestartTabs>;
  } catch {
    return null;
  }
  if (!kept || typeof kept !== "object") return null;
  const has = (id: string | null | undefined): id is string => !!id && live.has(id);

  const tree = pruneLayoutSessions(kept.splitTree ?? null, new Set(live));
  const panes = listLeaves(tree);
  const pane = panes.find((p) => p.id === kept.focusedPaneId) ?? findFirstLeaf(tree);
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
    openFileTabs: Array.isArray(kept.openFileTabs) ? kept.openFileTabs : [],
    editorOverlay: kept.editorOverlay ?? null,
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
