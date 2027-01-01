import { SaveLayout, SetFocusedSession } from "../../../wailsjs/go/main/App";
import { EMPTY_WORKSPACE, requestPanelFocus } from "@/lib/panelFocus";
import { closeTab } from "@/lib/panes";
import { pickedFromSidebar } from "@/lib/sidebars";
import { currentScope, focusSession } from "@/lib/sessions";
import {
  activateTabInPane,
  findLeafBySession,
  leaf,
  listLeaves,
  openTabInPane,
  removeTabFromPane,
  uiStore,
} from "@/store/ui";
import { handOver } from "./handOver";

/**
 * The New tab lives in the pane tree like a session tab, under an id no
 * session can have. Nothing exists until it is sent, and a saved layout
 * drops it on the next launch (layouts are pruned to live sessions).
 */
export const NEW_CHAT_TAB_ID = "qterm-new-chat";

export function isNewChatTab(id: string | null | undefined): boolean {
  return id === NEW_CHAT_TAB_ID;
}

/**
 * Opens the New tab in the focused pane, or switches to it if it is already
 * open. With no tab open the workspace is showing it as it is.
 */
export function openNewChat() {
  pickedFromSidebar();
  const showing = !uiStore.get().splitTree;
  if (showing) uiStore.set({ appMode: "workspace" });
  else openNewChatTab();
  // The box takes the caret straight away, wherever New was asked for.
  requestPanelFocus(showing ? EMPTY_WORKSPACE : NEW_CHAT_TAB_ID, { force: true });
}

/** The New tab as a tab of its own, even where the workspace already shows it. Returns its pane. */
export function openNewChatTab(): string {
  const state = uiStore.get();
  let tree = state.splitTree;
  let paneId: string;
  const existing = findLeafBySession(tree, NEW_CHAT_TAB_ID);
  if (tree && existing) {
    tree = activateTabInPane(tree, existing.id, NEW_CHAT_TAB_ID);
    paneId = existing.id;
  } else if (tree) {
    const leaves = listLeaves(tree);
    paneId =
      state.focusedPaneId && leaves.some((l) => l.id === state.focusedPaneId)
        ? state.focusedPaneId
        : leaves[0].id;
    tree = openTabInPane(tree, paneId, NEW_CHAT_TAB_ID);
  } else {
    const created = leaf(NEW_CHAT_TAB_ID);
    tree = created;
    paneId = created.id;
  }
  uiStore.set({
    appMode: "workspace",
    splitTree: tree,
    focusedPaneId: paneId,
    focusedSessionId: NEW_CHAT_TAB_ID,
  });
  return paneId;
}

/** Closes the New tab wherever it is. */
export async function closeNewChat() {
  const pane = findLeafBySession(uiStore.get().splitTree, NEW_CHAT_TAB_ID);
  if (pane) await closeTab(pane.id, NEW_CHAT_TAB_ID);
}

const APPEAR_TIMEOUT_MS = 3000;

async function waitForSession(id: string): Promise<boolean> {
  const deadline = performance.now() + APPEAR_TIMEOUT_MS;
  while (performance.now() < deadline) {
    if (uiStore.get().sessions.some((s) => s.id === id)) return true;
    await new Promise((resolve) => window.setTimeout(resolve, 60));
  }
  return false;
}

/**
 * Puts a session made from the New tab (an orchestrator's lead, a bot) where the tab
 * was, once the session list has it.
 */
export async function replaceNewChatTab(sessionId: string) {
  if (!(await waitForSession(sessionId))) {
    await closeNewChat();
    return;
  }
  if (!findLeafBySession(uiStore.get().splitTree, NEW_CHAT_TAB_ID)) {
    await handOver(() => void focusSession(sessionId), sessionId);
    return;
  }
  await handOver(() => takeNewChatPlace(sessionId), sessionId);
}

function takeNewChatPlace(sessionId: string) {
  const state = uiStore.get();
  const pane = findLeafBySession(state.splitTree, NEW_CHAT_TAB_ID);
  if (!state.splitTree || !pane) return;
  let tree = openTabInPane(state.splitTree, pane.id, sessionId, NEW_CHAT_TAB_ID);
  // Already open in that pane: the tab only had to go.
  if (findLeafBySession(tree, NEW_CHAT_TAB_ID)) tree = removeTabFromPane(tree, pane.id, NEW_CHAT_TAB_ID) ?? tree;
  uiStore.set({ splitTree: tree, focusedPaneId: pane.id, focusedSessionId: sessionId });
  void SetFocusedSession(sessionId);
  void SaveLayout(currentScope(), tree as never);
}
