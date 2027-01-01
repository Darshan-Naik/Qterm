import { isTouch } from "./narrow";
import {
  keyGesture,
  PANEL_FOCUS_CONTROLS,
  pointerGesture,
  shouldFocusPanel,
  type FocusReason,
  type Gesture,
} from "./panelFocusRules";

// The one place that moves the keyboard into the tab in front: a chat's message
// box, a terminal, an editor, the New tab's box. Each says how it takes the focus
// (registerPanelFocus); whoever brings a tab forward asks here, and the rules
// (panelFocusRules) say whether the user would want it.

/** What the New tab answers to where the workspace shows it with no tab open. */
export const EMPTY_WORKSPACE = "qterm-empty-workspace";

type Target = {
  /** False when there is nothing to focus yet. */
  focus: () => boolean | void;
  container: () => HTMLElement | null;
};

type FocusOptions = { reason?: FocusReason; force?: boolean };

const RETRY_MS = 50;
/** A chat or an editor can take this long to be there. */
const GIVE_UP_MS = 3000;
/** How long to wait for a palette or a menu to finish closing. */
const CLOSING_MS = 350;
/** A closing dialog gives the focus back a moment after it is gone: one more look then. */
const SETTLE_MS = 140;
const CLICK_WINDOW_MS = 500;
const DRAG_PX = 5;

const POPUPS = ["dialog", "alertdialog", "menu", "listbox"].map((role) => `[role="${role}"]`);
const OPEN_OVERLAY = [
  ...POPUPS.map((popup) => `${popup}:not([data-state="closed"])`),
  "[data-sidebar-drawer]",
  "[data-hotkey-recording]",
].join(",");
const CLOSING_OVERLAY = POPUPS.map((popup) => `${popup}[data-state="closed"]`).join(",");
const IN_OVERLAY = POPUPS.join(",");
const RESIZE_HANDLE = '[role="separator"][aria-orientation]';

const targets = new Map<string, Target>();

let watching = false;
let gesture: Gesture = "none";
let gestureAt = 0;
let pressedAt = 0;
let pressedOn: EventTarget | null = null;
let pressFrom: { x: number; y: number } | null = null;
let dragging = false;
let latest = 0;
let timer = 0;

const isDrawn = (el: Element) => el.getClientRects().length > 0;

function isField(el: Element | null): el is HTMLElement {
  return (
    el instanceof HTMLElement &&
    isDrawn(el) &&
    // xterm's own hidden textarea is a terminal, not a field of ours.
    !el.classList.contains("xterm-helper-textarea") &&
    (el.isContentEditable || el.matches("input,textarea,select"))
  );
}

function hasSelection(): boolean {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.toString()) return false;
  const node = selection.anchorNode;
  const el = node instanceof Element ? node : node?.parentElement;
  return !el || isDrawn(el);
}

function note(next: Gesture | null) {
  if (!next) return;
  gesture = next;
  gestureAt = performance.now();
}

function watch() {
  if (watching) return;
  watching = true;
  const on = <K extends keyof WindowEventMap>(type: K, listener: (e: WindowEventMap[K]) => void) =>
    window.addEventListener(type, listener, { capture: true, passive: true });
  const element = (e: Event) => (e.target instanceof Element ? e.target : null);

  on("keydown", (e) => {
    const el = element(e);
    const inTerminal = !!el?.classList.contains("xterm-helper-textarea");
    note(keyGesture(e, inTerminal || isField(el), !!el?.closest(IN_OVERLAY)));
  });
  on("pointerdown", (e) => {
    const el = element(e);
    const onResizeHandle = !!el?.closest(RESIZE_HANDLE);
    pressedAt = performance.now();
    pressedOn = e.target;
    if (e.button === 0) {
      pressFrom = { x: e.clientX, y: e.clientY };
      dragging = onResizeHandle;
    }
    note(
      pointerGesture({
        button: e.button,
        onResizeHandle,
        inField: isField(el),
        onControl: !!el?.closest(PANEL_FOCUS_CONTROLS),
      })
    );
  });
  on("pointermove", (e) => {
    if (!pressFrom || dragging) return;
    if (Math.hypot(e.clientX - pressFrom.x, e.clientY - pressFrom.y) < DRAG_PX) return;
    dragging = true;
    note("drag");
  });
  const release = () => {
    pressFrom = null;
    dragging = false;
  };
  on("pointerup", release);
  on("pointercancel", release);
  window.addEventListener("blur", release);
  on("dragstart", () => {
    dragging = true;
    note("drag");
  });
  on("dragend", () => {
    release();
    note("drag");
  });
}

function wanted(container: HTMLElement | null, reason: FocusReason, force: boolean, started: number): boolean {
  const now = performance.now();
  const active = document.activeElement;
  // A slow first load (a lazy editor chunk) shouldn't age out the gesture that asked for it.
  const gestureAgeMs =
    gesture === "none" ? Infinity : Math.max(0, (gestureAt <= started ? started : now) - gestureAt);
  return shouldFocusPanel({
    reason,
    force,
    windowVisible: document.visibilityState === "visible",
    overlayOpen: document.querySelector(OPEN_OVERLAY) !== null,
    panelInert: !!container?.closest("[inert]"),
    gesture,
    gestureAgeMs,
    clickedInPanel:
      !!container && pressedOn instanceof Node && now - pressedAt <= CLICK_WINDOW_MS && container.contains(pressedOn),
    dragging,
    hasSelection: hasSelection(),
    focusInPanel: !!container && !!active && container.contains(active),
    typingElsewhere: isField(active) && !active.closest('[data-region="workspace"]'),
  });
}

/** Says how a tab takes the keyboard, for as long as it is mounted. */
export function registerPanelFocus(
  tabId: string,
  focus: Target["focus"],
  container: Target["container"]
): () => void {
  watch();
  const target: Target = { focus, container };
  targets.set(tabId, target);
  return () => {
    if (targets.get(tabId) === target) targets.delete(tabId);
  };
}

/** Moves the keyboard to a tab once it is there, unless the user is busy elsewhere. */
export function requestPanelFocus(tabId: string | null, { reason = "activate", force = false }: FocusOptions = {}) {
  // The caret brings a keyboard over half of what was opened: a tap in the box asks for it.
  if (isTouch()) return;
  watch();
  window.clearTimeout(timer);
  const mine = ++latest;
  if (!tabId) return;
  const started = performance.now();
  const again = (ms: number, run: () => void) => {
    timer = window.setTimeout(() => mine === latest && run(), ms);
  };

  const attempt = () => {
    const waited = performance.now() - started;
    if (document.querySelector(OPEN_OVERLAY) || document.querySelector(CLOSING_OVERLAY)) {
      if (waited < CLOSING_MS) again(RETRY_MS, attempt);
      return;
    }
    const target = targets.get(tabId);
    if (!wanted(target?.container() ?? null, reason, force, started)) return;
    if (!target || target.focus() === false) {
      if (waited < GIVE_UP_MS) again(RETRY_MS, attempt);
      return;
    }
    const then = gestureAt;
    again(SETTLE_MS, () => {
      // Typed or clicked since: it is where they want it.
      if (gestureAt !== then) return;
      const still = targets.get(tabId);
      if (still && wanted(still.container(), reason, force, started)) still.focus();
    });
  };
  // The tab mounts on the frame after the one it was asked for in.
  requestAnimationFrame(() => mine === latest && attempt());
}
