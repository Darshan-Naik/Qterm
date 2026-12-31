import { SetFocusedSession } from "../../wailsjs/go/main/App";
import { focusSession, setActiveScope } from "@/lib/sessions";
import { isWorkspaceTab } from "@/lib/workspaceTabs";
import {
  activateTabInPane,
  findLeafBySession,
  uiStore,
  type UIState,
} from "@/store/ui";
import {
  NavHistoryStack,
  navSnapshotsEqual,
  type NavSnapshot,
} from "./navHistoryCore";

export type { NavSnapshot } from "./navHistoryCore";
export { navSnapshotsEqual } from "./navHistoryCore";

/** The session a place shows is still there, or its tab still open. */
function isReachable(snap: NavSnapshot): boolean {
  const { sessions, splitTree } = uiStore.get();
  const id = snap.focusedSessionId;
  if (!id) return true;
  if (isWorkspaceTab(id)) return !!findLeafBySession(splitTree, id);
  return sessions.some((s) => s.id === id);
}

const stack = new NavHistoryStack(isReachable);
let applying = false;
let listening = false;
let coalesceQueued = false;
let unsub: (() => void) | null = null;

export function snapshotFromState(s: UIState): NavSnapshot {
  return {
    focusedSessionId: s.focusedSessionId,
    focusedPaneId: s.focusedPaneId,
    activeScope: s.activeScope,
    activeCheckout: s.focusedSessionId ? null : s.activeCheckout,
    sidebarView: s.sidebarView,
    reveal: (s.focusedSessionId && s.tabStates[s.focusedSessionId]?.reveal) || null,
    gitPanel: s.gitPanel,
    filesPanel: s.filesPanel,
    browserPanel: s.browserPanel,
    appMode: s.appMode,
    settingsPage: s.settingsPage,
  };
}

export function canNavigateBack(): boolean {
  return stack.canGoBack();
}

export function canNavigateForward(): boolean {
  return stack.canGoForward();
}

export function subscribeNavHistory(cb: () => void): () => void {
  return stack.subscribe(cb);
}

function recordFromStore() {
  const s = uiStore.get();
  if (s.appMode === "setup" || !s.uiReady) return;
  stack.push(snapshotFromState(s));
}

function scheduleRecord() {
  if (applying || !listening) return;
  if (coalesceQueued) return;
  coalesceQueued = true;
  queueMicrotask(() => {
    coalesceQueued = false;
    if (applying || !listening) return;
    recordFromStore();
  });
}

function navigableChanged(s: UIState, prev: UIState): boolean {
  return !navSnapshotsEqual(snapshotFromState(s), snapshotFromState(prev));
}

async function applySnapshot(snap: NavSnapshot) {
  applying = true;
  try {
    if (snap.activeScope !== uiStore.get().activeScope) {
      await setActiveScope(snap.activeScope);
    }
    const state = uiStore.get();

    const sessionStillLive =
      !!snap.focusedSessionId && state.sessions.some((x) => x.id === snap.focusedSessionId);
    // A tab that isn't a session is only reachable while it is still open.
    const openTab =
      !sessionStillLive && isWorkspaceTab(snap.focusedSessionId) && snap.focusedSessionId
        ? findLeafBySession(state.splitTree, snap.focusedSessionId)
        : null;

    if (openTab && state.splitTree && snap.focusedSessionId) {
      uiStore.set({
        splitTree: activateTabInPane(state.splitTree, openTab.id, snap.focusedSessionId),
        focusedPaneId: openTab.id,
        focusedSessionId: snap.focusedSessionId,
        ...(snap.reveal
          ? {
              tabStates: {
                ...state.tabStates,
                [snap.focusedSessionId]: { ...state.tabStates[snap.focusedSessionId], reveal: snap.reveal },
              },
            }
          : {}),
      });
    } else if (sessionStillLive && snap.focusedSessionId) {
      const inTree =
        state.splitTree && findLeafBySession(state.splitTree, snap.focusedSessionId);
      if (!inTree || state.focusedSessionId !== snap.focusedSessionId) {
        await focusSession(snap.focusedSessionId);
      } else if (snap.focusedPaneId && snap.focusedPaneId !== state.focusedPaneId) {
        uiStore.set({ focusedPaneId: snap.focusedPaneId, focusedSessionId: snap.focusedSessionId });
        void SetFocusedSession(snap.focusedSessionId);
      }
    } else if (!snap.focusedSessionId) {
      uiStore.set({ focusedSessionId: null, focusedPaneId: null });
    }

    // Restore view / panel / mode after session focus (focusSession only touches focus + tree).
    const mode = snap.appMode === "setup" ? uiStore.get().appMode : snap.appMode;
    uiStore.set({
      ...(snap.focusedSessionId ? null : { activeCheckout: snap.activeCheckout ?? null }),
      sidebarView: snap.sidebarView,
      gitPanel: snap.gitPanel,
      filesPanel: snap.filesPanel,
      browserPanel: snap.browserPanel,
      appMode: mode,
      settingsPage: snap.settingsPage,
    });
  } finally {
    queueMicrotask(() => {
      applying = false;
    });
  }
}

export function navigateBack(): boolean {
  const snap = stack.back();
  if (!snap) return false;
  void applySnapshot(snap);
  return true;
}

export function navigateForward(): boolean {
  const snap = stack.forward();
  if (!snap) return false;
  void applySnapshot(snap);
  return true;
}

/** Seed current location and start recording session / view / panel changes. */
export function startNavHistory(): () => void {
  if (unsub) unsub();
  listening = false;
  recordFromStore();
  listening = true;
  unsub = uiStore.subscribe((s, prev) => {
    if (s.sessions !== prev.sessions || s.splitTree !== prev.splitTree) {
      stack.notify();
    }
    if (applying) return;
    if (!navigableChanged(s, prev)) return;
    scheduleRecord();
  });
  // A mouse's own back and forward buttons do the same, as in a browser.
  const onMouse = (e: MouseEvent) => {
    if (e.button !== 3 && e.button !== 4) return;
    e.preventDefault();
    if (e.button === 3) navigateBack();
    else navigateForward();
  };
  window.addEventListener("mouseup", onMouse);
  return () => {
    window.removeEventListener("mouseup", onMouse);
    listening = false;
    unsub?.();
    unsub = null;
  };
}
