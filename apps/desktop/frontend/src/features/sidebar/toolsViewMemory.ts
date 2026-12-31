import { readDevice, readDeviceFlag, writeDevice } from "@/lib/deviceStore";
import type { SidebarView } from "@/store/types";

// The tools panel comes back as it was left: open or shut, on the section last used.

const VIEW_KEY = "qterm.toolsView";
const OPEN_KEY = "qterm.toolsOpen";

export function isToolsSidebarOpen(view: SidebarView): boolean {
  // Browser is its own surface / window, not a right-tools section.
  return view !== "sessions" && view !== "browser";
}

let lastToolsView: SidebarView = readDevice(VIEW_KEY) || "files";

/** The section last used, for the title bar's toggle to bring back. */
export function getLastToolsView(): SidebarView {
  return lastToolsView;
}

export function toolsViewAtLaunch(): SidebarView {
  return readDeviceFlag(OPEN_KEY, false) ? lastToolsView : "sessions";
}

export function rememberToolsView(view: SidebarView) {
  const open = isToolsSidebarOpen(view);
  writeDevice(OPEN_KEY, String(open));
  if (!open || view === lastToolsView) return;
  lastToolsView = view;
  writeDevice(VIEW_KEY, view);
}
