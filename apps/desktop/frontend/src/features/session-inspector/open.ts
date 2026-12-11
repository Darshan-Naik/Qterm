import { uiStore } from "@/store/ui";

/** Open the session inspector in the left activity rail. */
export function openSessionInspector() {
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
