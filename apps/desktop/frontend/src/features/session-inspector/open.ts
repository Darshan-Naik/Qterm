import { uiStore } from "@/store/ui";
import { rememberToolsView } from "@/features/sidebar/toolsViewMemory";

/** Open the session inspector in the right tool panel. */
export function openSessionInspector() {
  rememberToolsView("session");
  uiStore.set({
    sidebarView: "session",
    gitPanel: null,
    filesPanel: null,
    browserPanel: null,
  });
}

export function closeSessionInspector() {
  const s = uiStore.get();
  if (s.sidebarView !== "session") return;
  uiStore.set({ sidebarView: "sessions" });
}
