import { closeWorkspaceTab, openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { panelTabId, parsePanelTab } from "@/lib/panelTabs";
import { currentScope, isUnbound } from "@/lib/sessions";
import { collectSessionIds, findLeafBySession, openTabInPane, splitPane } from "@/store/ui";
import { uiStore } from "@/store/store";
import { SaveLayout } from "../../../wailsjs/go/main/App";
import { openInBrowserTab } from "./actions";
import { focusAddress } from "./addressFocus";

export function browserTabId(projectId: string, tabId?: string): string {
  return panelTabId({ kind: "browser", projectId, tabId });
}

/** Focus or open a specific browser page as its own workspace tab. */
export function openBrowserTab(projectId: string, tabId?: string) {
  uiStore.set({
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    terminalFindOpen: false,
  });
  openWorkspaceTab(browserTabId(projectId, tabId), isUnbound(projectId) ? null : projectId);
}

/** Create a new browser page and open it as its own workspace tab. */
export async function openNewBrowserTab(projectId: string, input = "about:blank") {
  const tab = await openInBrowserTab(projectId, input);
  if (!tab?.id) return;
  openBrowserTab(projectId, tab.id);
  if (input === "about:blank") focusAddress(tab.id);
}

/** Open a specific browser page if given, else a new browser tab. */
export function openBrowserPanel(projectId: string, tabId?: string) {
  if (tabId) {
    openBrowserTab(projectId, tabId);
    return;
  }
  void openNewBrowserTab(projectId);
}

/**
 * Shows the page an agent opened beside its chat in a right split pane without
 * taking focus from the user. If another browser tab for this project already
 * sits in a separate pane, it opens there instead of splitting again.
 */
export function showAgentPage(projectId: string, tabId: string) {
  const panelId = browserTabId(projectId, tabId);
  const s = uiStore.get();
  if (!s.splitTree || !s.focusedPaneId) {
    openBrowserTab(projectId, tabId);
    return;
  }
  if (findLeafBySession(s.splitTree, panelId)) return;
  // Reuse an existing browser pane when one is already open beside the focused pane.
  const otherBrowserPane = collectSessionIds(s.splitTree)
    .filter((id) => {
      const parsed = parsePanelTab(id);
      return parsed?.kind === "browser" && parsed.projectId === projectId;
    })
    .map((id) => findLeafBySession(s.splitTree, id))
    .find((leaf) => leaf && leaf.id !== s.focusedPaneId);
  const next = otherBrowserPane
    ? openTabInPane(s.splitTree, otherBrowserPane.id, panelId)
    : splitPane(s.splitTree, s.focusedPaneId, "horizontal", panelId, "after");
  uiStore.set({ splitTree: next });
  void SaveLayout(currentScope(), next as never);
}

/** Toggle the focused browser tab for a project, or open a new one. */
export function toggleBrowserPanel(projectId: string): boolean {
  const s = uiStore.get();
  const focused = parsePanelTab(s.focusedSessionId);
  if (focused?.kind === "browser" && focused.projectId === projectId && s.focusedSessionId) {
    closeWorkspaceTab(s.focusedSessionId);
    return false;
  }
  openBrowserPanel(projectId);
  return true;
}
