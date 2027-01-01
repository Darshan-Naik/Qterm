import { toast } from "sonner";
import { inBotSpace } from "@/lib/botSpace";
import { errorMessage } from "@/lib/errorMessage";
import { currentScope, DEFAULT_SCOPE, focusSession, isUnbound, scopeKey, setActiveScope } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { settleFiles } from "@/lib/askUnsaved";
import { confirm } from "@/lib/confirm";
import { resolveFileTabAbsPath } from "@/features/files/open";
import { documents } from "@/features/files/documents";
import { disposeSession } from "@/features/terminal/terminalEntries";
import { parseFileTab, parsePanelTab } from "@/lib/panelTabs";
import { isUnsaved } from "@/lib/unsavedWork";
import { removeAllUnpinnedTabsInTree } from "@/store/splits";
import { setOpenExtensionPanel } from "@/features/extensions/runtimeStore";
import {
  activateTabInPane,
  collectSessionIds,
  listLeaves,
  removeOtherTabsInPane,
  removePane,
  removeSessionFromTree,
  removeTabFromPane,
  removeTabsToRightInPane,
  removeUnpinnedTabsInPane,
  uiStore,
  type SessionInfo,
  type SplitNode,
  type TabState,
} from "@/store/ui";
import { BrowserClose, KillSession, SaveLayout, SetFocusedSession } from "../../wailsjs/go/main/App";

function pinnedTabs(): Set<string> {
  const { sessions, tabStates } = uiStore.get();
  return new Set([
    ...sessions.filter((s) => s.pinned).map((s) => s.id),
    ...Object.keys(tabStates).filter((id) => tabStates[id].pinned),
  ]);
}

/** A pane's tabs as its strip shows them: the pinned ones first. */
export function pinnedFirst(
  tabs: readonly string[],
  sessions: readonly SessionInfo[],
  tabStates: Record<string, TabState>
): { ordered: string[]; pinned: Set<string> } {
  const pinned = new Set([
    ...sessions.filter((s) => s.pinned).map((s) => s.id),
    ...tabs.filter((id) => tabStates[id]?.pinned),
  ]);
  return {
    ordered: [...tabs.filter((id) => pinned.has(id)), ...tabs.filter((id) => !pinned.has(id))],
    pinned,
  };
}

/** Brings a tab of a pane to the front and works in that pane. */
export function selectPaneTab(paneId: string, tabId: string, opts: { keepPreview?: boolean } = {}) {
  const cur = uiStore.get();
  const tree = cur.splitTree;
  const leaf = listLeaves(tree).find((l) => l.id === paneId);
  const next = tree && leaf && leaf.sessionId !== tabId ? activateTabInPane(tree, paneId, tabId) : tree;
  uiStore.set({
    splitTree: next,
    previewSessionId: !opts.keepPreview && cur.previewSessionId === tabId ? null : cur.previewSessionId,
    focusedPaneId: paneId,
    focusedSessionId: tabId,
  });
  // An extension's panel lies over the panes. It leaves when the focus moves,
  // which picking the tab already in focus doesn't do.
  setOpenExtensionPanel(null);
  void SetFocusedSession(tabId);
  if (next && next !== tree) void SaveLayout(currentScope(), next as never);
}

type TreeChange = (tree: SplitNode) => SplitNode | null;

/**
 * Takes tabs out of the panes, once unsaved text in them is dealt with: one
 * question for all of them, and none close when the user cancels. Every way a
 * user closes a tab goes through here.
 */
async function closeTabs(change: TreeChange, preferredPaneId?: string | null): Promise<boolean> {
  const { splitTree } = uiStore.get();
  if (!splitTree) return true;
  const kept = new Set(collectSessionIds(change(splitTree)));
  const closing = collectSessionIds(splitTree).filter((id) => !kept.has(id));
  const files = closing
    .flatMap((id) => parseFileTab(id) ?? [])
    .map(resolveFileTabAbsPath);
  // Only waited for when there is something to ask, so a plain close is immediate.
  if (files.some(isUnsaved) && !(await settleFiles(files))) return false;
  for (const file of files) documents.closed(file);
  // The panes may have changed while it was asked.
  const tree = uiStore.get().splitTree;
  if (!tree) return true;
  const next = change(tree);
  const keptAfter = new Set(collectSessionIds(next));
  const closingAfter = collectSessionIds(tree).filter((id) => !keptAfter.has(id));
  // Update the tree before closing native browser pages so browser:tab-closed
  // sees the tab already gone and never loops.
  applyTreeUpdate(next, preferredPaneId);
  for (const id of closingAfter) {
    const tab = parsePanelTab(id);
    if (tab?.kind === "browser" && tab.tabId) void BrowserClose(tab.tabId).catch(() => {});
  }
  await persistLayout(currentScope(), next);
  return true;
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
  await closeTabs((tree) => removeTabFromPane(tree, paneId, sessionId), paneId);
}

/** Closes a tab that isn't a session and goes back to the one last in front, where no strip shows what else is open. */
export async function leaveTab(paneId: string, tabId: string) {
  const { lastSessionId } = uiStore.get();
  await closeTab(paneId, tabId);
  // Kept, for what isn't saved in it.
  if (collectSessionIds(uiStore.get().splitTree).includes(tabId)) return;
  if (lastSessionId) await focusSession(lastSessionId, { mode: "preview" });
}

/** Close every unpinned tab in a pane except `sessionId`. */
export async function closeOtherTabs(paneId: string, sessionId: string) {
  await closeTabs((tree) => removeOtherTabsInPane(tree, paneId, sessionId, pinnedTabs()), paneId);
}

/** Close every unpinned tab to the right of `sessionId` in a pane. */
export async function closeTabsToRight(paneId: string, sessionId: string) {
  await closeTabs((tree) => removeTabsToRightInPane(tree, paneId, sessionId, pinnedTabs()), paneId);
}

/** Close all unpinned tabs in a pane (collapses the pane when none remain). */
export async function closeAllTabsInPane(paneId: string) {
  await closeTabs((tree) => removeUnpinnedTabsInPane(tree, paneId, pinnedTabs()), paneId);
}

/** Close all unpinned tabs in every pane. */
export async function closeAllTabs() {
  await closeTabs((tree) => removeAllUnpinnedTabsInTree(tree, pinnedTabs()));
}

/** Close an entire pane in the UI only — sessions, PTYs, and history stay. */
export async function closePane(paneId: string) {
  await closeTabs((tree) => removePane(tree, paneId));
}

/** Close every tab showing this session in the current layout (UI only). */
export async function closeSessionPanes(sessionId: string) {
  if (!collectSessionIds(uiStore.get().splitTree).includes(sessionId)) return;
  await closeTabs((tree) => removeSessionFromTree(tree, sessionId));
}

const without = (tree: SplitNode, ids: readonly string[]): SplitNode | null =>
  ids.reduce<SplitNode | null>((left, id) => left && removeSessionFromTree(left, id), tree);

/** Takes tabs out of the panes without asking: their file is gone, or they moved to a window. */
export async function detachTab(...tabIds: string[]) {
  const { splitTree } = uiStore.get();
  if (!splitTree) return;
  const open = new Set(collectSessionIds(splitTree));
  const ids = tabIds.filter((id) => open.has(id));
  if (!ids.length) return;
  const next = without(splitTree, ids);
  applyTreeUpdate(next);
  await persistLayout(currentScope(), next);
}

/** Drops workspace tabs showing a browser page that was already closed in Go. */
export async function detachBrowserTab(browserTabId: string) {
  const { splitTree } = uiStore.get();
  if (!splitTree || !browserTabId) return;
  const matching = collectSessionIds(splitTree).filter((id) => {
    const parsed = parsePanelTab(id);
    return parsed?.kind === "browser" && parsed.tabId === browserTabId;
  });
  if (matching.length) await detachTab(...matching);
}

/** The open tabs that belong to a project: its sessions, files, diffs, reviews and pull requests. */
function projectTabs(projectId: string): string[] {
  const { splitTree, sessions } = uiStore.get();
  const own = new Set(sessions.filter((s) => s.projectId === projectId).map((s) => s.id));
  return collectSessionIds(splitTree).filter((id) => own.has(id) || parsePanelTab(id)?.projectId === projectId);
}

/** Close every tab that belongs to this project (PTYs kept). False when the user kept unsaved edits. */
export async function closeProjectPanes(projectId: string): Promise<boolean> {
  const ids = projectTabs(projectId);
  return ids.length === 0 || closeTabs((tree) => without(tree, ids));
}

/** A project was taken off the app, by the user or an agent: its tabs, sessions and scope go with it. */
export async function forgetProject(projectId: string) {
  const tabs = projectTabs(projectId);
  const { projects, sessions, activeScope } = uiStore.get();
  uiStore.set({
    projects: projects.filter((p) => p.id !== projectId),
    sessions: sessions.filter((s) => s.projectId !== projectId),
  });
  if (activeScope === scopeKey(projectId)) await setActiveScope(DEFAULT_SCOPE);
  await detachTab(...tabs);
}

/** Ask to delete every session in a project (or Home), then kill PTYs / erase history. */
export async function requestDeleteProjectSessions(
  projectId: string,
  excludeIds?: ReadonlySet<string>
) {
  const home = isUnbound(projectId);
  const sessions = uiStore.get().sessions.filter((s) => {
    if (excludeIds?.has(s.id) || isPanelTerminal(s) || inBotSpace(s)) return false;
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
    try {
      await deleteSession(s.id);
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete the session"));
      break;
    }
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
  try {
    await deleteSession(sessionId);
  } catch (e) {
    toast.error(errorMessage(e, "Could not delete the session"));
  }
}

/** Delete session: kill PTY, erase history, remove from sidebar and layouts. */
export async function deleteSession(sessionId: string) {
  await KillSession(sessionId);
  const { splitTree, sessions } = uiStore.get();
  let next = splitTree;
  if (next && collectSessionIds(next).includes(sessionId)) {
    next = removeSessionFromTree(next, sessionId);
  }
  uiStore.set({
    sessions: sessions.filter((s) => s.id !== sessionId),
  });
  applyTreeUpdate(next);
  disposeSession(sessionId);
  await persistLayout(currentScope(), next);
}

/** Forget sessions the backend already removed: rows, panes and terminals. */
export async function forgetRemovedSessions(ids: readonly string[]) {
  if (!ids.length) return;
  const gone = new Set(ids);
  const { splitTree, sessions, archivedSessions, handoffSourceId } = uiStore.get();
  let next = splitTree;
  for (const id of ids) {
    if (next && collectSessionIds(next).includes(id)) next = removeSessionFromTree(next, id);
  }
  uiStore.set({
    sessions: sessions.filter((s) => !gone.has(s.id)),
    archivedSessions: archivedSessions.filter((s) => !gone.has(s.id)),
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
