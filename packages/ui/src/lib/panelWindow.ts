import { HandleDeepLink, OpenPanelWindow, OpenTabInMain } from "../../wailsjs/go/main/App";
import { readWindowKind } from "@/features/panels/panelParams";
import type { TabReveal } from "@/store/types";

/**
 * True in a window that shows one thing on its own (a session, a tab, the
 * browser). It has no panes: whatever is opened from it opens in the main window.
 */
export const IN_PANEL_WINDOW = (() => {
  const kind = readWindowKind();
  return kind !== null && kind !== "prompt";
})();

export function openTabInMainWindow(tabId: string, reveal?: TabReveal) {
  void OpenTabInMain(tabId, reveal?.line ?? 0, reveal?.column ?? 0);
}

export function showSessionInMainWindow(sessionId: string) {
  void HandleDeepLink(`qterm://session/${encodeURIComponent(sessionId)}`);
}

/** The key of a tab's own window. */
export const tabWindowKey = (tabId: string) => `tab:${tabId}`;

/** Opens a tab's own window, or brings it forward, at a place in it when one is given. */
export function showTabWindow(tabId: string, title: string, reveal?: TabReveal): Promise<void> {
  const params: Record<string, string> = { tab: tabId, title };
  if (reveal) {
    params.line = String(reveal.line);
    if (reveal.column) params.column = String(reveal.column);
  }
  return OpenPanelWindow(tabWindowKey(tabId), params);
}
