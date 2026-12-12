/** Resize handle overlays the sidebar edge without taking layout width. */
export const SIDEBAR_RESIZE_HANDLE_PX = 0;

/** Default width for the single right tools panel. */
export const TOOL_PANEL_DEFAULT_PX = 280;

/** Left sidebar shell: sessions column + resize handle (no activity rail). */
export function sidebarShellWidth(sidebarWidth: number) {
  return sidebarWidth + SIDEBAR_RESIZE_HANDLE_PX;
}

/** Right tools shell: panel width when open, zero when closed (no permanent rail). */
export function toolShellWidth(panelOpen: boolean, panelWidth = TOOL_PANEL_DEFAULT_PX) {
  return panelOpen ? panelWidth : 0;
}

/** Projects label sticky bar — keep in sync with `SIDEBAR_PROJECT_STICKY_TOP`. */
export const SIDEBAR_PROJECTS_STICKY_H = "h-6";

/** Project rows stick just under the Projects label (`h-6` → `top-6`). */
export const SIDEBAR_PROJECT_STICKY_TOP = "top-6";

/** Covers sub-pixel gaps so scrolled rows don’t flash between sticky layers. */
export const SIDEBAR_STICKY_SEAL =
  "shadow-[0_-1px_0_0_var(--sidebar),0_1px_0_0_var(--sidebar)]";
