import { uiStore } from "@/store/store";
import { BrowserFocus } from "../../../wailsjs/go/main/App";

/** Open the dedicated browser surface (independent of the right tools panel). */
export function openBrowserPanel(projectId: string) {
  uiStore.set({
    appMode: "workspace",
    browserPanel: { projectId },
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    terminalFindOpen: false,
  });
}

/**
 * Shows the page an agent opened beside its chat. With the browser open already
 * the user may be on a page of their own: it stays, and the new one is a tab.
 */
export async function showAgentPage(projectId: string, tabId: string) {
  if (uiStore.get().browserPanel) return;
  await BrowserFocus(tabId).catch(() => undefined);
  uiStore.set({ browserPanel: { projectId } });
}

export function closeBrowserPanel() {
  uiStore.set({ browserPanel: null });
}

/** Toggle the browser surface for a project. */
export function toggleBrowserPanel(projectId: string) {
  const current = uiStore.get().browserPanel;
  if (current?.projectId === projectId) {
    closeBrowserPanel();
    return;
  }
  openBrowserPanel(projectId);
}
