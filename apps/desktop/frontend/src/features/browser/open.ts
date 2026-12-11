import { uiStore } from "@/store/store";

export function openBrowserPanel(projectId: string) {
  uiStore.set({ browserPanel: { projectId }, filesPanel: null, gitPanel: null, editorOverlay: null });
}

export function closeBrowserPanel() {
  uiStore.set({ browserPanel: null });
}
