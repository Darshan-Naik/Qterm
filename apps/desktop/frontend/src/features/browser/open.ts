import { uiStore } from "@/store/store";
import { rememberToolsView } from "@/features/sidebar/toolsViewMemory";

export function openBrowserPanel(projectId: string) {
  rememberToolsView("browser");
  uiStore.set({
    browserPanel: { projectId },
    filesPanel: null,
    gitPanel: null,
    editorOverlay: null,
    sidebarView: "browser",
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
