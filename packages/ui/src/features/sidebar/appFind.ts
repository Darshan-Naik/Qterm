import { triggerAppFind } from "@/lib/findController";
import { isPanelTab } from "@/lib/panelTabs";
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
  "[data-terminal-drawer]",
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
  if (s.appMode !== "workspace") return false;
  if (document.querySelector('[role="dialog"]:not([data-state="closed"])')) return false;
  const el = engagedElement();
  if (el?.closest("[data-sidebar-root], [data-new-chat]")) return true;
  // The file, diff or pull request in front is what is being read, however it got there.
  if (isPanelTab(s.focusedSessionId)) return false;
  if (!el) return true;
  return !el.closest(OWN_FIND);
}

const TEXT_FIELD = 'input, textarea, [contenteditable="true"]';

/**
 * The search of the right panel's view, while the user is working in it. A
 * view marks its box, or the button that opens it, with data-tool-search.
 */
function focusToolSearch(): boolean {
  if (uiStore.get().appMode !== "workspace") return false;
  const el = engagedElement();
  const search = el?.closest("[data-tool-panel]")?.querySelector<HTMLElement>("[data-tool-search]");
  if (!el || !search) return false;
  // Another field here, like the commit message, keeps the keyboard.
  if (el !== search && el.matches(TEXT_FIELD)) return false;
  if (search instanceof HTMLInputElement) {
    search.focus();
    search.select();
  } else search.click();
  return true;
}

/**
 * ⌘F: the search of the right panel while that is being worked in, else the
 * session search in the sidebar, unless a terminal, editor, dialog,
 * text field or session has focus; those keep their own find.
 */
export function routeAppFind() {
  const now = Date.now();
  // The menu accelerator and the key handler can both fire for one press.
  if (now - lastAt < DEDUPE_MS) return;
  lastAt = now;
  if (focusToolSearch()) return;
  if (wantsSidebarSearch() && focusSidebarSearch()) return;
  if (!triggerAppFind({ dedupMs: 0 })) focusSidebarSearch();
}
