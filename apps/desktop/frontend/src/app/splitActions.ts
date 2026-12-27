import { toast } from "sonner";
import { createDefaultAgentChat, currentScope, DEFAULT_SCOPE, focusSession } from "@/lib/sessions";
import { shellFolder } from "@/lib/checkout";
import { errorMessage } from "@/lib/errorMessage";
import { listedSessions } from "@/lib/listedSession";
import { randomTerminalName } from "@/lib/terminalNames";
import { closePane, closeTab } from "@/lib/panes";
import { closeTerminalDrawerTab, TERMINAL_DRAWER_PANE_ID } from "@/lib/terminalPanel";
import { projectsInOrder, sessionsInOrder, stepThrough } from "@/features/sidebar/projectBuckets";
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
  const { sessions, projects, projectGroups, focusedSessionId } = uiStore.get();
  const live = listedSessions(sessions);
  const known = new Set(projects.map((p) => p.id));
  const order = [
    ...sessionsInOrder(live.filter((s) => !s.projectId || !known.has(s.projectId)), ""),
    ...projectsInOrder(projects, projectGroups).flatMap((p) =>
      sessionsInOrder(live.filter((s) => s.projectId === p.id), p.path)
    ),
  ];
  const next = stepThrough(order.map((s) => s.id), focusedSessionId, dir);
  if (next && next !== focusedSessionId) await focusSession(next);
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
  let sess: Awaited<ReturnType<typeof CreateSession>>;
  try {
    // Beside a session in a worktree, a shell there too.
    sess = await CreateSession(projectId, name, projectId ? shellFolder(before, projectId) : "");
  } catch (e) {
    toast.error(errorMessage(e, "Could not split the pane"));
    return;
  }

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
    worktree: sess.worktree || undefined,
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
