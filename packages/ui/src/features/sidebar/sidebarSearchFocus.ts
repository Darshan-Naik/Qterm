import { showLeftSidebar } from "@/lib/sidebars";
import { setZenMode, uiStore } from "@/store/ui";

/** Asks the sidebar header to open its search and focus it. */
export const FOCUS_SIDEBAR_SEARCH_EVENT = "qterm:focus-sidebar-search";

/** Opens and focuses the sidebar's session search. False outside the workspace. */
export function focusSidebarSearch(): boolean {
  const s = uiStore.get();
  if (s.appMode !== "workspace") return false;
  if (s.zenMode) setZenMode(false);
  showLeftSidebar();
  window.dispatchEvent(new CustomEvent(FOCUS_SIDEBAR_SEARCH_EVENT));
  return true;
}
