import { uiStore } from "@/store/store";

/** Open browser controls in the top bar (independent of the right tools panel). */
export function openBrowserPanel(projectId: string) {
  uiStore.set({
    browserPanel: { projectId },
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    terminalFindOpen: false,
  });
}

export function closeBrowserPanel() {
  uiStore.set({ browserPanel: null });
}

/** Toggle top-bar browser chrome for a project. */
export function toggleBrowserPanel(projectId: string) {
  const current = uiStore.get().browserPanel;
  if (current?.projectId === projectId) {
    closeBrowserPanel();
    return;
  }
  openBrowserPanel(projectId);
}
