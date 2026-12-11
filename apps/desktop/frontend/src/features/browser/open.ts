import { uiStore } from "@/store/store";

export function openBrowserPanel(projectId: string) {
  uiStore.set({
    browserPanel: { projectId },
    filesPanel: null,
    gitPanel: null,
    editorOverlay: null,
    sidebarView: "browser",
    sidebarOpen: true,
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    terminalFindOpen: false,
  });
}

export function closeBrowserPanel() {
  const s = uiStore.get();
  uiStore.set({
    browserPanel: null,
    sidebarView: s.sidebarView === "browser" ? "sessions" : s.sidebarView,
  });
}
