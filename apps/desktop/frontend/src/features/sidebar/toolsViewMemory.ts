import type { SidebarView } from "@/store/ui";

/** Last non-closed tools section so the top-bar toggle can restore it. */
let lastToolsView: SidebarView = "files";

export function rememberToolsView(view: SidebarView) {
  if (view !== "sessions") lastToolsView = view;
}

export function getLastToolsView(): SidebarView {
  return lastToolsView;
}

export function isToolsSidebarOpen(view: SidebarView) {
  return view !== "sessions";
}
