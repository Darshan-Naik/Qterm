import { closeWorkspaceTab, openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { panelTabId, parsePanelTab } from "@/lib/panelTabs";
import { isUnbound } from "@/lib/sessions";
import { collectSessionIds, findLeafBySession } from "@/store/ui";
import { uiStore } from "@/store/store";
import { BrowserFocus } from "../../../wailsjs/go/main/App";
import { openInBrowserTab } from "./actions";
import { focusAddress } from "./addressFocus";

export function browserTabId(projectId: string, tabId?: string): string {
  return panelTabId({ kind: "browser", projectId, tabId });
}

/** Focus or open a specific browser page as its own workspace tab. */
export function openBrowserTab(projectId: string, tabId?: string) {
  uiStore.set({
    browserPanel: null,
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
  if (input === "about:blank") focusAddress();
}

/** Open the browser as a workspace tab (specific tabId if given, else a new browser tab). */
export function openBrowserPanel(projectId: string, tabId?: string) {
  if (tabId) {
    openBrowserTab(projectId, tabId);
    return;
  }
  void openNewBrowserTab(projectId);
}

/**
 * Shows the page an agent opened beside its chat. With the browser open already
 * (either in a split or as a visible workspace tab) the user may be on a page
 * of their own: it stays, and the new one is a tab.
 */
export async function showAgentPage(projectId: string, tabId: string) {
  const s = uiStore.get();
  if (s.browserPanel) return;
  const visibleBrowser = collectSessionIds(s.splitTree).some((id) => {
    const parsed = parsePanelTab(id);
    if (parsed?.kind !== "browser" || parsed.projectId !== projectId) return false;
    const leaf = findLeafBySession(s.splitTree, id);
    return leaf?.sessionId === id;
  });
  if (visibleBrowser) return;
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
  const focused = parsePanelTab(s.focusedSessionId);
  if (focused?.kind === "browser" && focused.projectId === projectId && s.focusedSessionId) {
    closeWorkspaceTab(s.focusedSessionId);
    return;
  }
  openBrowserPanel(projectId);
}
