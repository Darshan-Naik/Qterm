import { currentScope, isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { confirm } from "@/lib/confirm";
import { disposeSession } from "@/features/terminal";
import {
  collectSessionIds,
  listLeaves,
  removeOtherTabsInPane,
  removePane,
  removeSessionFromTree,
  removeTabFromPane,
  removeTabsToRightInPane,
  removeUnpinnedTabsInPane,
  uiStore,
  type SplitNode,
} from "@/store/ui";
import { KillSession, SaveLayout, SetFocusedSession } from "../../wailsjs/go/main/App";

function pinnedSessionSet(): Set<string> {
  return new Set(uiStore.get().sessions.filter((s) => s.pinned).map((s) => s.id));
}

function applyTreeUpdate(next: SplitNode | null, preferredPaneId?: string | null) {
  const cur = uiStore.get();
  const leaves = listLeaves(next);
  const kept =
    (preferredPaneId && leaves.find((l) => l.id === preferredPaneId)) ||
    (cur.focusedPaneId && leaves.find((l) => l.id === cur.focusedPaneId)) ||
    leaves[0] ||
    null;
  const remaining = new Set(collectSessionIds(next));
  const nextPreview =
    cur.previewSessionId && remaining.has(cur.previewSessionId) ? cur.previewSessionId : null;
  uiStore.set({
    splitTree: next,
    previewSessionId: nextPreview,
    focusedPaneId: kept?.id || null,
    focusedSessionId: kept?.sessionId || null,
  });
  if (kept?.sessionId) void SetFocusedSession(kept.sessionId);
}

/** Close a single tab in a pane (collapses the pane only if it was the last tab). */
export async function closeTab(paneId: string, sessionId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  const next = removeTabFromPane(splitTree, paneId, sessionId);
  applyTreeUpdate(next, paneId);
  await persistLayout(currentScope(), next);
}

/** Close every unpinned tab in a pane except `sessionId`. */
export async function closeOtherTabs(paneId: string, sessionId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  const next = removeOtherTabsInPane(splitTree, paneId, sessionId, pinnedSessionSet());
  applyTreeUpdate(next, paneId);
  await persistLayout(currentScope(), next);
}

/** Close every unpinned tab to the right of `sessionId` in a pane. */
export async function closeTabsToRight(paneId: string, sessionId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  const next = removeTabsToRightInPane(splitTree, paneId, sessionId, pinnedSessionSet());
  applyTreeUpdate(next, paneId);
  await persistLayout(currentScope(), next);
}

/** Close all unpinned tabs in a pane (collapses the pane when none remain). */
export async function closeAllTabsInPane(paneId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  const next = removeUnpinnedTabsInPane(splitTree, paneId, pinnedSessionSet());
  applyTreeUpdate(next, paneId);
  await persistLayout(currentScope(), next);
}

/** Close an entire pane in the UI only — sessions, PTYs, and history stay. */
export async function closePane(paneId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  const next = removePane(splitTree, paneId);
  applyTreeUpdate(next);
  await persistLayout(currentScope(), next);
}

/** Close every tab showing this session in the current layout (UI only). */
export async function closeSessionPanes(sessionId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  if (!collectSessionIds(splitTree).includes(sessionId)) return;
  const next = removeSessionFromTree(splitTree, sessionId);
  applyTreeUpdate(next);
  await persistLayout(currentScope(), next);
}

/** Close every tab showing a session that belongs to this project (PTY kept). */
export async function closeProjectPanes(projectId: string) {
  const { splitTree, sessions } = uiStore.get();
  if (!splitTree) return;
  const ids = sessions.filter((s) => s.projectId === projectId).map((s) => s.id);
  if (!ids.length) return;
  let next: SplitNode | null = splitTree;
  for (const id of ids) {
    if (next) next = removeSessionFromTree(next, id);
  }
  applyTreeUpdate(next);
  await persistLayout(currentScope(), next);
}

/** Ask to delete every session in a project (or Home), then kill PTYs / erase history. */
export async function requestDeleteProjectSessions(
  projectId: string,
  excludeIds?: ReadonlySet<string>
) {
  const home = isUnbound(projectId);
  const sessions = uiStore.get().sessions.filter((s) => {
    if (excludeIds?.has(s.id) || isPanelTerminal(s)) return false;
    return home ? isUnbound(s.projectId) : s.projectId === projectId;
  });
  if (!sessions.length) return;
  const projectName = home
    ? "Home"
    : uiStore.get().projects.find((p) => p.id === projectId)?.name || "this project";
  const ok = await confirm({
    title: "Delete all sessions?",
    description: `Delete ${sessions.length} session${sessions.length === 1 ? "" : "s"} in “${projectName}”? This cannot be undone.`,
    confirmLabel: "Delete all",
    destructive: true,
  });
  if (!ok) return;
  for (const s of sessions) {
    await deleteSession(s.id);
  }
}

/** Ask to delete a session, then kill PTY / erase history if confirmed. */
export async function requestDeleteSession(sessionId: string) {
  const name = uiStore.get().sessions.find((s) => s.id === sessionId)?.name || "Session";
  const ok = await confirm({
    title: "Delete session?",
    description: `“${name}” will be removed permanently. This cannot be undone.`,
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;
  await deleteSession(sessionId);
}

/** Ask once, then delete every selected session and its history. */
export async function requestDeleteSelectedSessions() {
  const ids = uiStore.get().selectedSessionIds.slice();
  if (!ids.length) return;
  const ok = await confirm({
    title: `Delete ${ids.length} sessions?`,
    description: "Their history goes too. This cannot be undone.",
    confirmLabel: "Delete",
    destructive: true,
  });
  if (!ok) return;
  for (const id of ids) {
    await deleteSession(id);
  }
  uiStore.set({ selectedSessionIds: [] });
}

/** Delete session: kill PTY, erase history, remove from sidebar and layouts. */
export async function deleteSession(sessionId: string) {
  const { splitTree, sessions } = uiStore.get();
  let next = splitTree;
  if (next && collectSessionIds(next).includes(sessionId)) {
    next = removeSessionFromTree(next, sessionId);
  }
  uiStore.set({
    sessions: sessions.filter((s) => s.id !== sessionId),
  });
  applyTreeUpdate(next);
  await KillSession(sessionId);
  disposeSession(sessionId);
  await persistLayout(currentScope(), next);
}

/** Forget sessions the backend already removed: rows, panes and terminals. */
export async function forgetRemovedSessions(ids: readonly string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  const { splitTree, sessions, archivedSessions, selectedSessionIds, handoffSourceId } = uiStore.get();
  let next = splitTree;
  for (const id of ids) {
    if (next && collectSessionIds(next).includes(id)) next = removeSessionFromTree(next, id);
  }
  uiStore.set({
    sessions: sessions.filter((s) => !gone.has(s.id)),
    archivedSessions: archivedSessions.filter((s) => !gone.has(s.id)),
    selectedSessionIds: selectedSessionIds.filter((id) => !gone.has(id)),
    handoffSourceId: handoffSourceId && gone.has(handoffSourceId) ? null : handoffSourceId,
  });
  if (next !== splitTree) {
    applyTreeUpdate(next);
    await persistLayout(currentScope(), next);
  }
  for (const id of ids) disposeSession(id);
}

async function persistLayout(scope: string, next: SplitNode | null) {
  await SaveLayout(scope, (next || { type: "" }) as any);
}
