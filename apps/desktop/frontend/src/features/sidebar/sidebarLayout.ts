/** Resize handle is `w-1` (4px). Keep shell width math in one place. */
export const SIDEBAR_RESIZE_HANDLE_PX = 4;

/** Right tool activity rail is `w-10` (40px). */
export const TOOL_ACTIVITY_RAIL_PX = 40;

/** Default width for files / git / browser / extension panels on the right. */
export const TOOL_PANEL_DEFAULT_PX = 280;

/** Left sidebar shell: sessions column + resize handle (no activity rail). */
export function sidebarShellWidth(sidebarWidth: number) {
  return sidebarWidth + SIDEBAR_RESIZE_HANDLE_PX;
}

/** Right tool shell: optional panel + activity rail. */
export function toolShellWidth(panelOpen: boolean, panelWidth = TOOL_PANEL_DEFAULT_PX) {
  return TOOL_ACTIVITY_RAIL_PX + (panelOpen ? panelWidth : 0);
}

/** Projects label sticky bar — keep in sync with `SIDEBAR_PROJECT_STICKY_TOP`. */
export const SIDEBAR_PROJECTS_STICKY_H = "h-9";

/** Project rows stick just under the Projects label (`h-9` → `top-9`). */
export const SIDEBAR_PROJECT_STICKY_TOP = "top-9";

/** Covers sub-pixel gaps so scrolled rows don’t flash between sticky layers. */
export const SIDEBAR_STICKY_SEAL =
  "shadow-[0_-1px_0_0_var(--sidebar),0_1px_0_0_var(--sidebar)]";
