import { viewportRect } from "@/lib/viewportRect";
import { scopeKey } from "@/lib/sessions";
import {
  findLeafBySession,
  leaf,
  leafTabs,
  listLeaves,
  moveTabInPane,
  openTabInPane,
  removeSessionFromTree,
  splitPane,
  uiStore,
  type SplitNode,
} from "@/store/ui";
import { toast } from "sonner";
import {
  DeliverHandoff,
  ReorderSessions,
  SaveActiveScope,
  SaveLayout,
  SetFocusedSession,
} from "../../wailsjs/go/main/App";
import { errorMessage } from "@/lib/errorMessage";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { isWorkspaceTab, tabProjectId } from "@/lib/workspaceTabs";
import { compareSessions, moveSessionId } from "@/features/sidebar/groupProjectSessions";

export const SESSION_DRAG_MIME = "application/x-qterm-session";

export type DropEdge = "left" | "right" | "top" | "bottom" | "center";

/**
 * Same-window drag state. WKWebView often never fires HTML5 `drop` (only
 * dragover + dragend) when DisableWebViewDrop is on — we synthesize on dragend.
 */
let activeSessionDragId: string | null = null;
let lastSessionDragId: string | null = null;
let clearLastTimer = 0;
let dropHandled = false;
let lastPointer = { x: 0, y: 0 };
const dragListeners = new Set<() => void>();

function notifyDragListeners() {
  for (const fn of dragListeners) fn();
}

export function beginSessionDrag(sessionId: string) {
  window.clearTimeout(clearLastTimer);
  activeSessionDragId = sessionId;
  lastSessionDragId = sessionId;
  dropHandled = false;
  notifyDragListeners();
}

/** Track pointer during dragover so dragend can hit-test when `drop` never fires. */
export function trackSessionDragPoint(clientX: number, clientY: number) {
  lastPointer = { x: clientX, y: clientY };
}

export function markSessionDropHandled() {
  dropHandled = true;
}

/**
 * Called from dragend. If WKWebView skipped the `drop` event, open/split from
 * the last pointer position.
 */
export function finishSessionDragFromPoint(sessionId: string) {
  if (dropHandled) {
    endSessionDrag();
    return;
  }

  const { x, y } = lastPointer;
  const overlays = document.querySelectorAll<HTMLElement>("[data-session-drag-overlay]");
  overlays.forEach((el) => {
    el.style.pointerEvents = "none";
  });
  const el = document.elementFromPoint(x, y) as HTMLElement | null;
  overlays.forEach((node) => {
    node.style.pointerEvents = "";
  });

  const pane = el?.closest?.("[data-pane-id]") as HTMLElement | null;
  const tab = el?.closest?.("[data-pane-tab]") as HTMLElement | null;
  const empty = el?.closest?.("[data-drop-open-workspace]") as HTMLElement | null;
  const row = el?.closest?.("[data-session-row]") as HTMLElement | null;

  const targetRow = row?.dataset?.sessionRow || "";
  // Let go past a strip's tabs: at the end of it.
  const strip = tab ? null : el?.closest?.("[data-tab-strip]");
  const endTab = [...(strip?.querySelectorAll<HTMLElement>("[data-pane-tab]") ?? [])].pop()?.dataset.paneTab;
  const targetTab = tab?.dataset?.paneTab || "";
  if (row && targetRow && canReorderOnto(sessionId, targetRow)) {
    dropHandled = true;
    const place = rowDropPlace(viewportRect(row), y);
    afterSessionDrag(() => void reorderSessionDrop(sessionId, targetRow, place));
  } else if (tab && targetTab && pane?.dataset?.paneId && targetTab !== sessionId) {
    dropHandled = true;
    void dropTabOnTab(sessionId, pane.dataset.paneId, targetTab, tabDropPlace(viewportRect(tab), x));
  } else if (endTab && pane?.dataset?.paneId) {
    dropHandled = true;
    if (endTab !== sessionId) void dropTabOnTab(sessionId, pane.dataset.paneId, endTab, "after");
  } else if (pane?.dataset?.paneId) {
    const rect = viewportRect(pane);
    const edge = dropEdgeFromPoint(rect, x, y);
    dropHandled = true;
    void dropSessionOnPane(sessionId, pane.dataset.paneId, edge);
  } else if (empty) {
    dropHandled = true;
    void dropSessionOnOpenWorkspace(sessionId);
  }

  endSessionDrag();
}

export function endSessionDrag() {
  activeSessionDragId = null;
  notifyDragListeners();
  window.clearTimeout(clearLastTimer);
  clearLastTimer = window.setTimeout(() => {
    lastSessionDragId = null;
    notifyDragListeners();
  }, 100);
}

/** Runs once no session is being dragged: what a drop changes can glide then. */
export function afterSessionDrag(run: () => void) {
  if (!isSessionDragActive()) return run();
  const off = subscribeSessionDrag(() => {
    if (isSessionDragActive()) return;
    off();
    run();
  });
}

export function getActiveSessionDragId(): string | null {
  return activeSessionDragId ?? lastSessionDragId;
}

export function isSessionDragActive(): boolean {
  return activeSessionDragId != null;
}

export function subscribeSessionDrag(listener: () => void): () => void {
  dragListeners.add(listener);
  return () => {
    dragListeners.delete(listener);
  };
}

export function isSessionDrag(e: { dataTransfer: DataTransfer | null }): boolean {
  if (activeSessionDragId || lastSessionDragId) return true;
  const types = Array.from(e.dataTransfer?.types || []);
  if (types.includes(SESSION_DRAG_MIME)) return true;
  if (types.includes("text/plain")) {
    const plain = e.dataTransfer?.getData("text/plain") || "";
    if (plain.startsWith("qterm-session:")) return true;
  }
  return false;
}

export function readDraggedSessionId(e: { dataTransfer: DataTransfer | null }): string {
  if (activeSessionDragId) return activeSessionDragId;
  if (lastSessionDragId) return lastSessionDragId;
  const custom = e.dataTransfer?.getData(SESSION_DRAG_MIME)?.trim();
  if (custom) return custom;
  const plain = e.dataTransfer?.getData("text/plain")?.trim() || "";
  if (plain.startsWith("qterm-session:")) return plain.slice("qterm-session:".length).trim();
  return "";
}

export function dropEdgeFromPoint(rect: DOMRect, clientX: number, clientY: number): DropEdge {
  const x = (clientX - rect.left) / Math.max(1, rect.width);
  const y = (clientY - rect.top) / Math.max(1, rect.height);
  // The middle 40% (each axis) is the center; the rest splits toward the
  // nearest edge, the common gesture.
  const m = 0.3;
  const distLeft = x;
  const distRight = 1 - x;
  const distTop = y;
  const distBottom = 1 - y;
  const min = Math.min(distLeft, distRight, distTop, distBottom);
  if (min > m) return "center";
  if (min === distLeft) return "left";
  if (min === distRight) return "right";
  if (min === distTop) return "top";
  return "bottom";
}

export function splitEdgeFromPoint(rect: DOMRect, clientX: number, clientY: number): Exclude<DropEdge, "center"> {
  const edge = dropEdgeFromPoint(rect, clientX, clientY);
  if (edge !== "center") return edge;
  const x = (clientX - rect.left) / Math.max(1, rect.width);
  return x < 0.5 ? "left" : "right";
}

/** Above or below a sidebar row's middle. */
export function rowDropPlace(rect: DOMRect, clientY: number): "before" | "after" {
  return clientY < rect.top + rect.height / 2 ? "before" : "after";
}

/** Left or right of a tab's middle. */
export function tabDropPlace(rect: DOMRect, clientX: number): "before" | "after" {
  return clientX < rect.left + rect.width / 2 ? "before" : "after";
}

function isAgentSession(s: { kind?: string; adapterId?: string; agentCli?: string }): boolean {
  return s.kind === "agent" || !!s.adapterId || !!s.agentCli;
}

/** A sidebar row takes a dragged session when both are the same project's. */
export function canReorderOnto(draggedId: string, targetId: string): boolean {
  if (!draggedId || draggedId === targetId) return false;
  const { sessions } = uiStore.get();
  const dragged = sessions.find((s) => s.id === draggedId);
  const target = sessions.find((s) => s.id === targetId);
  return !!dragged && !!target && dragged.projectId === target.projectId;
}

/** Dropping one session on another's pane hands its conversation over. */
export function canMergeSessions(draggedId: string, targetId: string): boolean {
  if (!draggedId || !targetId || draggedId === targetId) return false;
  const { sessions } = uiStore.get();
  const dragged = sessions.find((s) => s.id === draggedId);
  const target = sessions.find((s) => s.id === targetId);
  return !!dragged && !!target && isAgentSession(dragged) && isAgentSession(target);
}

/** Save a dragged row's new place among its project's sessions. */
export async function reorderSessionDrop(
  draggedId: string,
  targetId: string,
  place: "before" | "after"
) {
  const { sessions } = uiStore.get();
  const dragged = sessions.find((s) => s.id === draggedId);
  if (!dragged) return;
  const projectId = dragged.projectId;
  const ordered = sessions
    .filter((s) => s.projectId === projectId && !isPanelTerminal(s))
    .sort(compareSessions)
    .map((s) => s.id);
  const next = moveSessionId(ordered, draggedId, targetId, place);
  const rank = new Map(next.map((id, i) => [id, i + 1]));
  // Shown at once; the backend's reply confirms it.
  uiStore.set({
    sessions: uiStore.get().sessions.map((s) =>
      rank.has(s.id) ? { ...s, sortOrder: rank.get(s.id) } : s
    ),
  });
  try {
    await ReorderSessions(projectId, next);
  } catch (e) {
    toast.error(errorMessage(e, "Could not save the order"));
  }
}

/** Hand the dragged session's conversation to the target's agent. */
export async function mergeSessionInto(sourceId: string, targetId: string) {
  const { sessions } = uiStore.get();
  const target = sessions.find((s) => s.id === targetId);
  try {
    await DeliverHandoff(sourceId, targetId);
    toast.message(`Context merged into ${target?.name || "the session"}`);
  } catch (e) {
    toast.error(errorMessage(e, "Could not merge the sessions"));
  }
}

async function persist(scope: string, tree: SplitNode | null) {
  await SaveLayout(scope, (tree || { type: "" }) as any);
}

/** The scope a dragged tab belongs to, or null when it is gone. A file in no project stays where it is. */
function dragScope(tabId: string): string | null {
  const { sessions, workspaceTabProjects, activeScope } = uiStore.get();
  const projectId = tabProjectId(tabId, sessions, workspaceTabProjects);
  if (projectId !== undefined) return scopeKey(projectId);
  return isWorkspaceTab(tabId) ? activeScope : null;
}

export async function dropSessionOnOpenWorkspace(sessionId: string) {
  const state = uiStore.get();
  const scope = dragScope(sessionId);
  if (scope === null) return;

  // Persist current project layout before switching away.
  if (state.splitTree && state.activeScope) {
    await persist(state.activeScope, state.splitTree);
  }

  const n = leaf(sessionId);
  uiStore.set({
    activeScope: scope,
    splitTree: n,
    focusedPaneId: n.id,
    focusedSessionId: sessionId,
  });
  void SetFocusedSession(sessionId);
  void SaveActiveScope(scope);
  await persist(scope, n);
}

/** Reorder a tab inside its pane, or move it into another pane beside `targetTabId`. */
export async function dropTabOnTab(
  tabId: string,
  targetPaneId: string,
  targetTabId: string,
  place: "before" | "after"
) {
  if (!tabId || !targetTabId || tabId === targetTabId) return;
  const state = uiStore.get();
  const scope = dragScope(tabId);
  if (scope === null) return;
  let tree = state.splitTree;
  if (!tree) return;
  const existing = findLeafBySession(tree, tabId);
  if (existing && existing.id !== targetPaneId) {
    const stripped = removeSessionFromTree(tree, tabId);
    if (!stripped) return;
    tree = stripped;
  }
  const liveTarget = listLeaves(tree).find((l) => l.id === targetPaneId);
  if (!liveTarget) return;
  tree = moveTabInPane(tree, liveTarget.id, tabId, targetTabId, place);
  const nextPreview = state.previewSessionId === tabId ? null : state.previewSessionId;
  uiStore.set({
    splitTree: tree,
    previewSessionId: nextPreview,
    focusedPaneId: liveTarget.id,
    focusedSessionId: tabId,
  });
  void SetFocusedSession(tabId);
  await persist(state.activeScope || scope, tree);
}

/**
 * Drop a session, or any other tab, onto a pane:
 * - center, both agent sessions: merges the dragged conversation into the
 *   pane's session (a hand-off the target agent reads)
 * - center otherwise: opens/moves it as a permanent tab in that pane
 * - edge (left/right/top/bottom): splits it into a new adjacent pane
 */
export async function dropSessionOnPane(
  sessionId: string,
  targetPaneId: string,
  edge: DropEdge
) {
  const state = uiStore.get();
  const scope = dragScope(sessionId);
  if (scope === null) return;

  const layoutScope = state.activeScope || scope;
  const nextPreview = state.previewSessionId === sessionId ? null : state.previewSessionId;

  let tree = state.splitTree;
  if (!tree) {
    await dropSessionOnOpenWorkspace(sessionId);
    return;
  }

  const target = listLeaves(tree).find((l) => l.id === targetPaneId);
  if (!target) return;

  if (edge === "center" && canMergeSessions(sessionId, target.sessionId)) {
    await mergeSessionInto(sessionId, target.sessionId);
    return;
  }

  if (edge === "center") {
    const existingLeaf = findLeafBySession(tree, sessionId);
    if (existingLeaf && existingLeaf.id !== targetPaneId) {
      const stripped = removeSessionFromTree(tree, sessionId);
      if (stripped) tree = stripped;
    }
    const liveTarget = listLeaves(tree).find((l) => l.id === targetPaneId) ?? listLeaves(tree)[0];
    if (!liveTarget) {
      await dropSessionOnOpenWorkspace(sessionId);
      return;
    }
    tree = openTabInPane(tree, liveTarget.id, sessionId);
    uiStore.set({
      splitTree: tree,
      previewSessionId: nextPreview,
      focusedPaneId: liveTarget.id,
      focusedSessionId: sessionId,
    });
    void SetFocusedSession(sessionId);
    await persist(layoutScope, tree);
    return;
  }

  // The only tab of the pane it was dropped on has nothing to split from.
  if (leafTabs(target).length === 1 && target.sessionId === sessionId) {
    uiStore.set({
      previewSessionId: nextPreview,
      focusedPaneId: targetPaneId,
      focusedSessionId: sessionId,
    });
    void SetFocusedSession(sessionId);
    return;
  }

  const prevLeaf = findLeafBySession(tree, sessionId);
  if (prevLeaf) {
    const stripped = removeSessionFromTree(tree, sessionId);
    if (!stripped) {
      await dropSessionOnOpenWorkspace(sessionId);
      return;
    }
    tree = stripped;
  }

  if (!listLeaves(tree).some((l) => l.id === targetPaneId)) {
    await dropSessionOnOpenWorkspace(sessionId);
    return;
  }

  const direction = edge === "left" || edge === "right" ? "horizontal" : "vertical";
  const place = edge === "left" || edge === "top" ? "before" : "after";
  tree = splitPane(tree, targetPaneId, direction, sessionId, place);
  const shown = findLeafBySession(tree, sessionId);

  uiStore.set({
    splitTree: tree,
    previewSessionId: nextPreview,
    focusedPaneId: shown?.id ?? targetPaneId,
    focusedSessionId: sessionId,
  });
  void SetFocusedSession(sessionId);
  await persist(layoutScope, tree);
}
