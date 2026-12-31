// Which sidebars a window has room for. What the user asked for is kept as it is:
// one that doesn't fit only steps aside, and is back once there is room again.
// Pure; lib/sidebars.ts keeps the store in step with it.

/** The least the panes are left with before a sidebar gives way. The right one goes first. */
export const MIN_WORKSPACE_PX = 460;

export type Side = "left" | "right";

/** `drawer`: over the workspace, where even one sidebar beside it would crush it. */
export type SidebarPlace = "inline" | "drawer" | "hidden";

/**
 * A sidebar the user opened though there is no room for it. `fromClosed`: it was
 * closed before, so putting it away closes it again; else it only steps aside.
 */
export type SidebarOverride = { side: Side; fromClosed: boolean };

export type SidebarWants = {
  /** The window's width in the app's own pixels (its zoom taken out). */
  window: number;
  leftWidth: number;
  rightWidth: number;
  leftOpen: boolean;
  rightOpen: boolean;
  /** Zen mode: neither is shown but the one asked for, however much room there is. */
  zen?: boolean;
  override: SidebarOverride | null;
};

export type SidebarPlaces = {
  left: SidebarPlace;
  right: SidebarPlace;
  /** Shown or not, it would lie over the workspace: so it slides without resizing what is under it. */
  leftFloats: boolean;
  rightFloats: boolean;
  override: SidebarOverride | null;
};

export const SIDEBARS_AT_FIRST: SidebarPlaces = {
  left: "inline",
  right: "hidden",
  leftFloats: false,
  rightFloats: false,
  override: null,
};

export function placeSidebars(w: SidebarWants): SidebarPlaces {
  const spare = w.window - MIN_WORKSPACE_PX;
  const left = w.leftOpen ? w.leftWidth : 0;
  const right = w.rightOpen ? w.rightWidth : 0;
  const rightFits = !w.zen && left + right <= spare;
  const leftFits = !w.zen && left <= spare;

  let { override } = w;
  const asked = override && (override.side === "left" ? w.leftOpen : w.rightOpen);
  if (!asked || (rightFits && leftFits)) override = null;

  let leftShown = w.leftOpen && leftFits;
  let rightShown = w.rightOpen && rightFits;
  if (override) {
    const bothFit = w.leftWidth + w.rightWidth <= spare;
    if (override.side === "right") {
      rightShown = true;
      leftShown &&= bothFit;
    } else {
      leftShown = true;
      rightShown &&= bothFit;
    }
  }
  const place = (shown: boolean, width: number): SidebarPlace =>
    !shown ? "hidden" : width <= spare ? "inline" : "drawer";
  return {
    left: place(leftShown, w.leftWidth),
    right: place(rightShown, w.rightWidth),
    leftFloats: w.leftWidth > spare,
    rightFloats: w.rightWidth > spare,
    override,
  };
}

/** What showing or hiding a sidebar changes: whether it is open, and the override. */
export function toggleSidebar(w: SidebarWants, side: Side): { open: boolean; override: SidebarOverride | null } {
  const isOpen = side === "left" ? w.leftOpen : w.rightOpen;
  const { override } = placeSidebars(w);
  if (placeSidebars(w)[side] !== "hidden") {
    if (override?.side !== side) return { open: false, override };
    return { open: !override.fromClosed, override: null };
  }
  const shown = { ...w, override: null, ...(side === "left" ? { leftOpen: true } : { rightOpen: true }) };
  const fits = placeSidebars(shown)[side] !== "hidden";
  return { open: true, override: fits ? null : { side, fromClosed: !isOpen } };
}
