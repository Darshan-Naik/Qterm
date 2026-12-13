import { toast } from "sonner";
import { createDefaultAgentChat, currentScope, DEFAULT_SCOPE, focusSession } from "@/lib/sessions";
import { randomTerminalName } from "@/lib/terminalNames";
import { closePane, closeTab } from "@/lib/panes";
import { closeTerminalDrawerTab, isPanelTerminal, TERMINAL_DRAWER_PANE_ID } from "@/lib/terminalPanel";
import { closeEditorOverlay, closeFileTab, fileTabId } from "@/features/files/open";
import { findLeafBySession, leaf, listLeaves, splitPane, uiStore } from "@/store/ui";
import { CreateSession, SaveLayout } from "../../wailsjs/go/main/App";

export function cycleFocus(dir: number) {
  const leaves = listLeaves(uiStore.get().splitTree);
  if (!leaves.length) return;
  const idx = Math.max(0, leaves.findIndex((l) => l.id === uiStore.get().focusedPaneId));
  const next = leaves[(idx + dir + leaves.length) % leaves.length];
  uiStore.set({ focusedPaneId: next.id, focusedSessionId: next.sessionId });
}

/** Next/previous session across all projects (sidebar order). */
export async function cycleTerminal(dir: number) {
  const state = uiStore.get();
  const sessions = state.sessions.filter((s) => !isPanelTerminal(s));
  if (!sessions.length) return;
  if (sessions.length === 1) {
    await focusSession(sessions[0].id);
    return;
  }

  let idx = sessions.findIndex((s) => s.id === state.focusedSessionId);
  if (idx < 0) idx = 0;
  const next = sessions[(idx + dir + sessions.length) % sessions.length];
  await focusSession(next.id);
}

export async function splitFocused(direction: "horizontal" | "vertical") {
  const before = uiStore.get();
  const beforeLeaves = listLeaves(before.splitTree);
  const targetPaneId =
    before.focusedPaneId && beforeLeaves.some((l) => l.id === before.focusedPaneId)
      ? before.focusedPaneId
      : beforeLeaves[0]?.id;
  const scope = currentScope();
  if (!targetPaneId) {
    await createDefaultAgentChat();
    return;
  }
  const projectId = scope === DEFAULT_SCOPE ? "" : scope;
  const name = randomTerminalName(before.sessions.map((s) => s.name));
  const sess = await CreateSession(projectId, name, "");

  // Re-read store after await so concurrent session/layout mutations are preserved.
  const state = uiStore.get();
  const livePaneId =
    listLeaves(state.splitTree).some((l) => l.id === targetPaneId)
      ? targetPaneId
      : state.focusedPaneId || listLeaves(state.splitTree)[0]?.id;
  const next =
    state.splitTree && livePaneId
      ? splitPane(state.splitTree, livePaneId, direction, sess.id)
      : leaf(sess.id);
  const shown = findLeafBySession(next, sess.id);
  const exists = state.sessions.some((s) => s.id === sess.id);
  const created = {
    id: sess.id,
    name: sess.name,
    projectId: sess.projectId || "",
    cwd: sess.cwd,
    createdAt: new Date().toISOString(),
  };

  uiStore.set({
    sessions: exists ? state.sessions : [...state.sessions, created],
    splitTree: next,
    focusedPaneId: shown?.id ?? null,
    focusedSessionId: sess.id,
    editorOverlay: null,
  });
  await SaveLayout(scope, next as any);
  toast.message(direction === "horizontal" ? "Split right" : "Split down");
}

export async function closeFocused() {
  const { editorOverlay, focusedPaneId, focusedSessionId, splitTree } = uiStore.get();
  if (editorOverlay?.kind === "file") {
    await closeFileTab(fileTabId(editorOverlay));
    return;
  }
  if (editorOverlay?.kind === "diff" || editorOverlay?.kind === "review") {
    closeEditorOverlay();
    return;
  }
  if (focusedPaneId === TERMINAL_DRAWER_PANE_ID && focusedSessionId) {
    closeTerminalDrawerTab(focusedSessionId);
    return;
  }
  if (!focusedPaneId || !splitTree) return;
  if (focusedSessionId) {
    await closeTab(focusedPaneId, focusedSessionId);
    return;
  }
  await closePane(focusedPaneId);
}
