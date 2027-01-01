import { SaveActiveScope, SaveLayout, SetFocusedSession } from "../../wailsjs/go/main/App";
import { setOpenExtensionPanel } from "@/features/extensions/runtimeStore";
import { closeSessionPanes } from "@/lib/panes";
import { pickedFromSidebar } from "@/lib/sidebars";
import { panelUpdatesForScope, scopeKey } from "@/lib/sessions";
import {
  activateTabInPane,
  collectSessionIds,
  findFirstLeaf,
  findLeafBySession,
  leaf,
  listLeaves,
  openTabInPane,
  removeSessionFromTree,
  uiStore,
  type SplitNode,
  type TabReveal,
  type TabState,
} from "@/store/ui";
import { panelTabTitle, parsePanelTab, previewTabOf } from "./panelTabs";
import { IN_PANEL_WINDOW, openTabInMainWindow, showTabWindow, tabWindowKey } from "./panelWindow";

export type OpenTabOptions = {
  /** The tab whose place it takes (the New tab). */
  replaceTabId?: string;
  /** Open it only to be looked at: it takes the place of the last one opened that way. */
  preview?: boolean;
  /** Where in a file to go. */
  reveal?: TabReveal;
};

/**
 * Opens a tab that isn't a session (an orchestrator, a schedule, a file, a
 * diff, a review, a pull request) in its project's workspace, or brings it to
 * the front when it is already open anywhere in the panes. A null project
 * leaves the active one as it is. A tab in a window of its own is shown there.
 */
export function openWorkspaceTab(tabId: string, projectId: string | null, opts: OpenTabOptions = {}) {
  if (IN_PANEL_WINDOW) {
    openTabInMainWindow(tabId, opts.reveal);
    return;
  }
  const state = uiStore.get();
  const panel = parsePanelTab(tabId);
  if (state.undockedPanels[tabWindowKey(tabId)]) {
    void showTabWindow(tabId, panel ? panelTabTitle(panel) : "", opts.reveal);
    return;
  }
  const nextScope = projectId === null ? state.activeScope : scopeKey(projectId);
  const scopeChanged = nextScope !== state.activeScope;
  const tree = state.splitTree;
  const existing = findLeafBySession(tree, tabId);
  const previewed =
    opts.preview && panel && !existing ? previewTabOf(panel.kind, collectSessionIds(tree), state.tabStates) : null;
  const replaceTabId = opts.replaceTabId ?? previewed ?? undefined;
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
    ...(panel
      ? { tabStates: openedStates(state.tabStates, tabId, !!existing, previewed, opts) }
      : tabId in tabProjects || projectId === null
        ? {}
        : { workspaceTabProjects: { ...tabProjects, [tabId]: projectId } }),
    appMode: state.appMode === "settings" ? "workspace" : state.appMode,
    splitTree: next,
    focusedPaneId: paneId,
    focusedSessionId: tabId,
  });
  // An extension's panel lies over the panes, and leaves when the focus moves;
  // this tab may have had it already.
  setOpenExtensionPanel(null);
  pickedFromSidebar();
  if (scopeChanged) void SaveActiveScope(nextScope);
  void SetFocusedSession(tabId);
  // Saved under the scope a restart loads, so the tab comes back with it.
  if (next !== tree || scopeChanged) void SaveLayout(nextScope, next as never);
}

function openedStates(
  states: Record<string, TabState>,
  tabId: string,
  wasOpen: boolean,
  replaced: string | null,
  opts: OpenTabOptions
): Record<string, TabState> {
  const before = states[tabId];
  const next = { ...states };
  if (replaced) delete next[replaced];
  next[tabId] = {
    ...before,
    // Opened to stay, a tab only being looked at stays; never the other way.
    preview: opts.preview ? (wasOpen ? before?.preview : true) : false,
    reveal: opts.reveal ?? before?.reveal,
  };
  return next;
}

/** Closes the view only: the orchestrator or schedule itself stays. */
export function closeWorkspaceTab(tabId: string) {
  return closeSessionPanes(tabId);
}
