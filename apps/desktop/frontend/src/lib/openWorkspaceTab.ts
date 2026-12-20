import { SaveActiveScope, SaveLayout, SetFocusedSession } from "../../wailsjs/go/main/App";
import { closeSessionPanes } from "@/lib/panes";
import { panelUpdatesForScope, scopeKey } from "@/lib/sessions";
import {
  activateTabInPane,
  findFirstLeaf,
  findLeafBySession,
  leaf,
  listLeaves,
  openTabInPane,
  removeSessionFromTree,
  uiStore,
  type SplitNode,
} from "@/store/ui";

/**
 * Opens an orchestrator's or automation's tab in its project's workspace, or brings
 * its tab to the front when one is already open anywhere in the panes. With
 * `replaceTabId` (the New tab), it takes that tab's place.
 */
export function openWorkspaceTab(tabId: string, projectId: string, opts?: { replaceTabId?: string }) {
  const state = uiStore.get();
  const nextScope = scopeKey(projectId);
  const scopeChanged = nextScope !== state.activeScope;
  const tree = state.splitTree;
  const existing = findLeafBySession(tree, tabId);
  const replaceTabId = opts?.replaceTabId;
  const replacing = replaceTabId ? findLeafBySession(tree, replaceTabId) : null;
  let next: SplitNode;
  let paneId: string;
  if (tree && existing) {
    next = existing.sessionId === tabId ? tree : activateTabInPane(tree, existing.id, tabId);
    if (replaceTabId && replacing) next = removeSessionFromTree(next, replaceTabId) ?? next;
    paneId = existing.id;
  } else if (tree) {
    const leaves = listLeaves(tree);
    paneId =
      replacing?.id ??
      (state.focusedPaneId && leaves.some((l) => l.id === state.focusedPaneId)
        ? state.focusedPaneId
        : findFirstLeaf(tree)!.id);
    next = openTabInPane(tree, paneId, tabId, replacing ? replaceTabId : undefined);
  } else {
    const created = leaf(tabId);
    next = created;
    paneId = created.id;
  }
  // Known before the list has it, so a just-made orchestrator's tab already follows its project.
  const tabProjects = state.workspaceTabProjects;
  uiStore.set({
    ...(scopeChanged ? { activeScope: nextScope, ...panelUpdatesForScope(state, nextScope) } : {}),
    ...(tabId in tabProjects ? {} : { workspaceTabProjects: { ...tabProjects, [tabId]: projectId } }),
    appMode: state.appMode === "settings" ? "workspace" : state.appMode,
    splitTree: next,
    focusedPaneId: paneId,
    focusedSessionId: tabId,
    editorOverlay: null,
  });
  if (scopeChanged) void SaveActiveScope(nextScope);
  void SetFocusedSession(tabId);
  // Saved under the scope a restart loads, so the tab comes back with it.
  if (next !== tree || scopeChanged) void SaveLayout(nextScope, next as never);
}

/** Closes the view only: the orchestrator or automation itself stays. */
export function closeWorkspaceTab(tabId: string) {
  return closeSessionPanes(tabId);
}
