import { closeWorkspaceTab, openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { panelTabId } from "@/lib/panelTabs";
import { isUnbound } from "@/lib/sessions";
import { findLeafBySession } from "@/store/ui";
import { uiStore } from "@/store/store";
import { BrowserFocus } from "../../../wailsjs/go/main/App";

export function browserTabId(projectId: string): string {
  return panelTabId({ kind: "browser", projectId });
}

/** Open the browser as a workspace tab (users can split it whenever they want). */
export function openBrowserPanel(projectId: string) {
  uiStore.set({
    browserPanel: null,
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    terminalFindOpen: false,
  });
  openWorkspaceTab(browserTabId(projectId), isUnbound(projectId) ? null : projectId);
}

/**
 * Shows the page an agent opened beside its chat. With the browser open already
 * (either in a split or as a visible workspace tab) the user may be on a page
 * of their own: it stays, and the new one is a tab.
 */
export async function showAgentPage(projectId: string, tabId: string) {
  const s = uiStore.get();
  if (s.browserPanel) return;
  const leaf = findLeafBySession(s.splitTree, browserTabId(projectId));
  if (leaf && leaf.sessionId === browserTabId(projectId)) return;
  await BrowserFocus(tabId).catch(() => undefined);
  uiStore.set({ browserPanel: { projectId } });
}

export function closeBrowserPanel() {
  uiStore.set({ browserPanel: null });
}

/** Toggle the browser for a project. */
export function toggleBrowserPanel(projectId: string) {
  const s = uiStore.get();
  if (s.browserPanel?.projectId === projectId) {
    closeBrowserPanel();
    return;
  }
  const tabId = browserTabId(projectId);
  if (s.focusedSessionId === tabId) {
    closeWorkspaceTab(tabId);
    return;
  }
  openBrowserPanel(projectId);
}
