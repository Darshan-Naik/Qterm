import type { SidebarView } from "@/store/ui";

/** Last non-closed tools section so the top-bar toggle can restore it. */
let lastToolsView: SidebarView = "files";

function isToolsSection(view: SidebarView): boolean {
  // Browser lives in the top bar, not the right tools panel.
  return view !== "sessions" && view !== "browser";
}

export function rememberToolsView(view: SidebarView) {
  if (isToolsSection(view)) lastToolsView = view;
}

export function getLastToolsView(): SidebarView {
  return isToolsSection(lastToolsView) ? lastToolsView : "files";
}

export function isToolsSidebarOpen(view: SidebarView) {
  return isToolsSection(view);
}
