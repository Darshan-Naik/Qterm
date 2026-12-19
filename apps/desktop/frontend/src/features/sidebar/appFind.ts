import { triggerAppFind } from "@/lib/findController";
import { uiStore } from "@/store/ui";
import { focusSidebarSearch } from "./sidebarSearchFocus";

/** Places with a find of their own; ⌘F there stays with them. */
const OWN_FIND = [
  ".xterm",
  ".monaco-editor",
  "iframe",
  "webview",
  '[role="dialog"]',
  "[data-pane-id]",
  "input",
  "textarea",
  '[contenteditable="true"]',
].join(", ");

const DEDUPE_MS = 40;

let lastPointerTarget: Element | null = null;
let tracking = false;
let lastAt = 0;

function trackPointer() {
  if (tracking) return;
  tracking = true;
  window.addEventListener(
    "pointerdown",
    (event) => {
      lastPointerTarget = event.target instanceof Element ? event.target : null;
    },
    { capture: true, passive: true }
  );
}

// Watch from load so the first ⌘F knows what was last clicked.
trackPointer();

/** Focus when it is on something, else the last thing clicked. */
function engagedElement(): Element | null {
  const active = document.activeElement;
  if (active && active !== document.body && active !== document.documentElement) return active;
  return lastPointerTarget?.isConnected ? lastPointerTarget : null;
}

function wantsSidebarSearch(): boolean {
  const s = uiStore.get();
  if (s.appMode !== "workspace" || s.editorOverlay) return false;
  if (document.querySelector('[role="dialog"]')) return false;
  const el = engagedElement();
  if (!el) return true;
  if (el.closest("[data-sidebar-root], [data-new-chat]")) return true;
  return !el.closest(OWN_FIND);
}

/**
 * ⌘F: the session search in the sidebar, unless a terminal, editor, dialog,
 * text field or session has focus; those keep their own find.
 */
export function routeAppFind() {
  const now = Date.now();
  // The menu accelerator and the key handler can both fire for one press.
  if (now - lastAt < DEDUPE_MS) return;
  lastAt = now;
  if (wantsSidebarSearch() && focusSidebarSearch()) return;
  if (!triggerAppFind({ dedupMs: 0 })) focusSidebarSearch();
}
