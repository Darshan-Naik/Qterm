// When the keyboard goes to the tab that was just brought in front, and when it
// stays where it is. Pure, so the rules can be tested on their own; panelFocus.ts
// watches the page and applies them.

/** `launch`: the window's first tab. `activate`: a tab brought forward since. */
export type FocusReason = "launch" | "activate";

/** The last thing the user did, as far as it says where they want to be. */
export type Gesture = "none" | "navigate" | "typing" | "drag" | "panel-click";

export type FocusFacts = {
  reason: FocusReason;
  /** Asked for outright (New, a shortcut to a session): only an overlay or a drag holds it back. */
  force: boolean;
  windowVisible: boolean;
  overlayOpen: boolean;
  /** The panel is behind something, like Settings. */
  panelInert: boolean;
  gesture: Gesture;
  gestureAgeMs: number;
  /** The pointer just went down inside the panel: it puts the focus where it was pointed. */
  clickedInPanel: boolean;
  dragging: boolean;
  hasSelection: boolean;
  focusInPanel: boolean;
  /** Typing in the sidebar's search, a rename: anywhere outside the panes. */
  typingElsewhere: boolean;
};

/** What a pointer press treats as going somewhere, rather than settling in place. */
export const PANEL_FOCUS_CONTROLS =
  'button,a,[role="button"],[role="tab"],[role="option"],[role="menuitem"],[role="treeitem"],[data-pane-tab],[data-nav-row]';

/**
 * A tab can come forward by itself (a schedule fires, a bot starts something):
 * only one that follows what the user just did takes the keyboard.
 */
export const GESTURE_WINDOW_MS = 1000;

export function shouldFocusPanel(f: FocusFacts): boolean {
  if (!f.windowVisible || f.overlayOpen || f.panelInert || f.dragging) return false;
  if (f.reason === "launch") return !f.hasSelection && !f.typingElsewhere;
  if (f.force) return true;
  return (
    f.gesture === "navigate" &&
    f.gestureAgeMs <= GESTURE_WINDOW_MS &&
    !f.hasSelection &&
    !f.clickedInPanel &&
    !f.focusInPanel &&
    !f.typingElsewhere
  );
}

export type KeyLike = {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
};

const MODIFIERS = new Set(["Meta", "Control", "Alt", "Shift", "CapsLock"]);
const EDITING = new Set(["c", "v", "x", "a", "z", "y"]);
const TEXT_MOTION = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Backspace",
  "Delete",
  "Home",
  "End",
]);

/** What a key says of where the user is going. Null: nothing, keep what was known. */
export function keyGesture(e: KeyLike, inField: boolean, inOverlay: boolean): "navigate" | "typing" | null {
  if (MODIFIERS.has(e.key)) return null;
  const mod = e.metaKey || e.ctrlKey;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (mod || e.altKey) {
    // Copying what is selected in a chat goes nowhere.
    if (mod && !e.altKey && (key === "c" || key === "a")) return inField ? "typing" : null;
    if (inField && mod && !e.altKey && (EDITING.has(key) || TEXT_MOTION.has(e.key))) return "typing";
    if (inField && !mod && (TEXT_MOTION.has(e.key) || e.key.length === 1)) return "typing";
    return "navigate";
  }
  if (e.key === "Enter") return inOverlay || !inField ? "navigate" : "typing";
  if (e.key === "Escape") return inOverlay ? "navigate" : null;
  if (inField) return "typing";
  return e.key === " " ? "navigate" : null;
}

export type PointerLike = {
  button: number;
  onResizeHandle: boolean;
  inField: boolean;
  /** A button, a tab, a row: something that takes the user somewhere. */
  onControl: boolean;
};

/** What a press says of it. Null: a right-click opens a menu and goes nowhere. */
export function pointerGesture(p: PointerLike): Gesture | null {
  if (p.button !== 0 && p.button !== 1) return null;
  if (p.onResizeHandle) return "drag";
  if (p.inField) return "typing";
  return p.onControl ? "navigate" : "panel-click";
}
