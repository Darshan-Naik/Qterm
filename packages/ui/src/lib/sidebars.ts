import { isToolsSidebarOpen, rememberToolsView } from "@/features/sidebar/toolsViewMemory";
import { DRAG_CLASS } from "@/lib/dragResize";
import { isNarrow } from "@/lib/narrow";
import { placeSidebars, toggleSidebar, type Side, type SidebarOverride, type SidebarWants } from "@/lib/sidebarRoom";
import { UI_ZOOM_DEFAULT } from "@/store/defaults";
import { persistUIPrefs, shownZoom, uiStore, type UIState } from "@/store/ui";

// Keeps which sidebars are shown in step with the window's room for them. Opening
// one from anywhere (a key, a row, an agent) shows it, room or not: what is asked
// for is always seen.

function wants(s: UIState, override: SidebarOverride | null = s.sidebars.override): SidebarWants {
  return {
    window: window.innerWidth / (shownZoom(s.uiZoom) / UI_ZOOM_DEFAULT),
    leftWidth: s.sidebarWidth + (s.sidebarLayout === "project" ? s.projectRailWidth : 0),
    rightWidth: s.toolsWidth,
    leftOpen: s.sidebarOpen,
    rightOpen: isToolsSidebarOpen(s.sidebarView),
    zen: s.zenMode,
    override,
  };
}

/** Shows the sidebars the window has room for. */
export function settleSidebars(override?: SidebarOverride | null) {
  const s = uiStore.get();
  const next = placeSidebars(wants(s, override));
  const now = s.sidebars;
  if ((Object.keys(next) as (keyof typeof next)[]).every((key) => next[key] === now[key])) return;
  uiStore.set({ sidebars: next });
}

/** Shows a sidebar that is open but has stepped aside. */
export function revealSidebar(side: Side) {
  if (uiStore.get().sidebars[side] !== "hidden") return;
  settleSidebars(toggleSidebar(wants(uiStore.get()), side).override);
}

/** On a phone a sidebar covers what is picked in it, so picking something puts it away. */
export function pickedFromSidebar() {
  if (isNarrow()) settleSidebars(null);
}

const STARTED = "qterm.started";

/** A phone opens on the list of sessions. Loaded again, as when the connection is back, it stays where it was. */
export function startOnList() {
  if (!isNarrow() || sessionStorage.getItem(STARTED)) return;
  sessionStorage.setItem(STARTED, "1");
  settleSidebars({ side: "left", fromClosed: false });
}

/** What the sidebar's button does: whether it should be open now, once the room is seen to. */
export function toggledOpen(side: Side): boolean {
  const now = wants(uiStore.get());
  const { open, override } = toggleSidebar(now, side);
  // Opened from closed, the store's change sees to it (followSidebarRoom).
  if (open && (side === "left" ? now.leftOpen : now.rightOpen)) settleSidebars(override);
  return open;
}

export function toggleLeftSidebar() {
  uiStore.set({ sidebarOpen: toggledOpen("left") });
  void persistUIPrefs();
}

export function showLeftSidebar() {
  if (uiStore.get().sidebarOpen) {
    revealSidebar("left");
    return;
  }
  uiStore.set({ sidebarOpen: true });
  void persistUIPrefs();
}

const ROOM: (keyof UIState)[] = [
  "sidebarOpen",
  "sidebarView",
  "sidebarWidth",
  "toolsWidth",
  "sidebarLayout",
  "projectRailWidth",
  "uiZoom",
  "zenMode",
];

/** Follows the window's size and what is opened. Returns how to stop. */
export function followSidebarRoom(): () => void {
  // A handle being dragged isn't pulled from under the pointer: it settles on release.
  const dragging = () => document.documentElement.classList.contains(DRAG_CLASS);
  const resized = () => {
    if (!dragging()) settleSidebars();
  };
  settleSidebars();
  const off = uiStore.subscribe((s, prev) => {
    if (s.sidebarView !== prev.sidebarView) rememberToolsView(s.sidebarView);
    if (ROOM.every((key) => s[key] === prev[key]) || dragging()) return;
    if (s.zenMode && !prev.zenMode) return settleSidebars(null);
    // Just opened, or on another view: shown whatever the room.
    const asked: Side | null = !prev.uiReady
      ? null
      : s.sidebarOpen && !prev.sidebarOpen
        ? "left"
        : s.sidebarView !== prev.sidebarView && isToolsSidebarOpen(s.sidebarView)
          ? "right"
          : null;
    if (!asked) return settleSidebars();
    const before = wants(s);
    const wasOpen = asked === "left" ? prev.sidebarOpen : isToolsSidebarOpen(prev.sidebarView);
    if (asked === "left") before.leftOpen = wasOpen;
    else before.rightOpen = wasOpen;
    const shown = prev.sidebars[asked] !== "hidden";
    settleSidebars(shown ? undefined : toggleSidebar(before, asked).override);
  });
  window.addEventListener("resize", resized);
  // After the handle's own listener has let go.
  const released = () => window.setTimeout(resized, 0);
  window.addEventListener("pointerup", released);
  return () => {
    off();
    window.removeEventListener("resize", resized);
    window.removeEventListener("pointerup", released);
  };
}
