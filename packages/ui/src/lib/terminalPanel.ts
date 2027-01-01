import { Call } from "@/engine/runtime";
import { writeDevice, writeDeviceJSON } from "@/lib/deviceStore";
import { shellFolder } from "@/lib/checkout";
import { deleteSession } from "@/lib/panes";
import { isNarrow } from "@/lib/narrow";
import { isUnbound } from "@/lib/sessions";
import { randomTerminalName } from "@/lib/terminalNames";
import { IN_PANEL_WINDOW } from "@/lib/panelWindow";
import {
  clampTerminalDrawerHeight,
  drawerLayout,
  drawerLeaf,
  drawerScopeKey,
  drawerTerminalsForScope,
  frontDrawerPane,
  isTerminalDrawerPaneId,
  resolveTerminalDrawerScope,
  TERMINAL_DRAWER_HEIGHT_KEY,
  TERMINAL_DRAWER_LAYOUTS_KEY,
  TERMINAL_PANEL_CREATED_BY,
} from "@/lib/terminalDrawerState";
import { UI_ZOOM_DEFAULT } from "@/store/defaults";
import {
  activateTabInPane,
  dropTabBeside,
  dropTabOnPane,
  findLeafBySession,
  listLeaves,
  openTabInPane,
  removeOtherTabsInPane,
  removeSessionFromTree,
  removeTabsToRightInPane,
  removeUnpinnedTabsInPane,
  resizeSplit,
  shownZoom,
  splitPane,
  uiStore,
  type DropEdge,
  type SessionInfo,
  type SplitNode,
  type UIState,
} from "@/store/ui";
import { SetFocusedSession } from "../../wailsjs/go/main/App";

export {
  clampTerminalDrawerHeight,
  drawerLayout,
  drawerScopeKey,
  drawerTerminalsForScope,
  frontDrawerPane,
  isPanelTerminal,
  isTerminalDrawerPaneId,
  resolveTerminalDrawerScope,
  shouldAutoCloseTerminalDrawer,
  terminalDrawerMaxHeight,
  TERMINAL_DRAWER_MIN_HEIGHT,
} from "@/lib/terminalDrawerState";

type CreatedPanelTerminalDTO = {
  id: string;
  name: string;
  projectId?: string;
  cwd: string;
  worktree?: string;
  createdBy?: string;
};

/** Spawn a shell owned exclusively by the bottom terminal panel. */
export async function createPanelTerminalSession(
  projectId: string,
  name: string,
  cwd: string
): Promise<SessionInfo> {
  const created = (await Call.ByName(
    "main.App.CreatePanelTerminal",
    projectId,
    name,
    cwd
  )) as CreatedPanelTerminalDTO;
  return {
    id: created.id,
    name: created.name,
    projectId: created.projectId || projectId,
    cwd: created.cwd,
    worktree: created.worktree,
    kind: "terminal",
    view: "cli",
    createdBy: created.createdBy || TERMINAL_PANEL_CREATED_BY,
    createdAt: new Date().toISOString(),
  };
}

/** True when the dedicated bottom terminal panel is open. */
export function isTerminalPanelOpen(s: UIState): boolean {
  return s.terminalDrawerOpen;
}

export function setTerminalDrawerHeight(px: number, persist = true) {
  const windowHeight =
    typeof window !== "undefined"
      ? window.innerHeight / (shownZoom(uiStore.get().uiZoom) / UI_ZOOM_DEFAULT)
      : undefined;
  const clamped = clampTerminalDrawerHeight(px, windowHeight);
  uiStore.set({ terminalDrawerHeight: clamped });
  if (persist) {
    writeDevice(TERMINAL_DRAWER_HEIGHT_KEY, String(clamped));
  }
}

/** Restore focus to a live pane in the main workspace when the drawer closes or empties. */
function restoreWorkspaceFocus() {
  const cur = uiStore.get();
  if (!isTerminalDrawerPaneId(cur.focusedPaneId)) return;
  const leaves = listLeaves(cur.splitTree);
  // With one pane on the page, that is the one the terminals lay over.
  const under = isNarrow() && cur.lastSessionId ? findLeafBySession(cur.splitTree, cur.lastSessionId) : null;
  const target = under ?? leaves[0] ?? null;
  uiStore.set({
    focusedPaneId: target?.id ?? null,
    focusedSessionId: target?.sessionId ?? null,
  });
  if (target?.sessionId) void SetFocusedSession(target.sessionId);
}

/** Hide the bottom terminal panel without killing any running terminal PTYs. */
export function closeTerminalDrawer() {
  if (!uiStore.get().terminalDrawerOpen) return;
  uiStore.set({ terminalDrawerOpen: false });
  restoreWorkspaceFocus();
}

/** Keeps the groups for the next launch, without those of shells that are gone. */
export function saveDrawerLayouts() {
  if (IN_PANEL_WINDOW) return;
  const s = uiStore.get();
  const alive = Object.keys(s.terminalDrawerLayouts).filter((scope) => drawerTerminalsForScope(s, scope).length > 0);
  writeDeviceJSON(TERMINAL_DRAWER_LAYOUTS_KEY, Object.fromEntries(alive.map((scope) => [scope, drawerLayout(s, scope)])));
}

function putLayout(scope: string, layout: SplitNode | null, more?: Partial<UIState>) {
  uiStore.set((s) => ({ ...more, terminalDrawerLayouts: { ...s.terminalDrawerLayouts, [scope]: layout } }));
  saveDrawerLayouts();
}

/** Puts the panel up with `layout`, and the keyboard in one of its terminals. */
function showIn(scope: string, layout: SplitNode, sessionId: string, more?: Partial<UIState>) {
  putLayout(scope, layout, {
    ...more,
    terminalDrawerOpen: true,
    focusedPaneId: findLeafBySession(layout, sessionId)?.id ?? null,
    focusedSessionId: sessionId,
  });
  void SetFocusedSession(sessionId);
}

const scopeOf = (s: UIState, sessionId: string) => {
  const session = s.sessions.find((x) => x.id === sessionId);
  return session ? drawerScopeKey(session.projectId) : resolveTerminalDrawerScope(s);
};

const withSession = (s: UIState, info: SessionInfo) =>
  s.sessions.some((x) => x.id === info.id) ? s.sessions : [...s.sessions, info];

/** The scope's groups with a terminal as a tab: where it is one already, else in the group worked in. */
function withTab(s: UIState, scope: string, sessionId: string): SplitNode {
  const layout = drawerLayout(s, scope);
  const pane = findLeafBySession(layout, sessionId);
  if (layout && pane) return activateTabInPane(layout, pane.id, sessionId);
  const front = frontDrawerPane(layout, s.terminalDrawerPaneId);
  return layout && front ? openTabInPane(layout, front.id, sessionId) : drawerLeaf(sessionId);
}

async function newShell(scopeArg?: string): Promise<{ scope: string; info: SessionInfo }> {
  const s = uiStore.get();
  const scope = scopeArg ? drawerScopeKey(scopeArg) : resolveTerminalDrawerScope(s);
  const name = randomTerminalName(s.sessions.map((x) => x.name));
  return { scope, info: await createPanelTerminalSession(isUnbound(scope) ? "" : scope, name, shellFolder(s, scope)) };
}

/** Create a fresh plain shell in the given scope (or active scope) and open it in the group worked in. */
export async function createDrawerTerminal(scopeArg?: string): Promise<SessionInfo> {
  const { scope, info } = await newShell(scopeArg);
  // Read after the await, so what changed meanwhile is kept.
  const now = uiStore.get();
  showIn(scope, withTab(now, scope, info.id), info.id, { sessions: withSession(now, info) });
  return info;
}

/** The same in a group of its own, to the right of the one worked in. */
export async function splitDrawerTerminal(scopeArg?: string): Promise<SessionInfo> {
  const { scope, info } = await newShell(scopeArg);
  const now = uiStore.get();
  const layout = drawerLayout(now, scope);
  const front = frontDrawerPane(layout, now.terminalDrawerPaneId);
  const alone = drawerLeaf(info.id);
  const next = layout && front ? dropTabOnPane(layout, front.id, info.id, "right", alone) : null;
  showIn(scope, next ?? alone, info.id, { sessions: withSession(now, info) });
  return info;
}

/** Focus (and reopen tab if needed) an existing terminal inside the bottom drawer. */
export function selectDrawerTerminal(sessionId: string) {
  const now = uiStore.get();
  if (!now.sessions.some((x) => x.id === sessionId)) return;
  const scope = scopeOf(now, sessionId);
  showIn(scope, withTab(now, scope, sessionId), sessionId);
}

/** A shell that ended took its tab, or its whole group, from under the keyboard: it goes on in what is left. */
export function followDrawerFocus(layout: SplitNode) {
  const s = uiStore.get();
  if (!isTerminalDrawerPaneId(s.focusedPaneId)) return;
  const front = frontDrawerPane(layout, s.focusedPaneId);
  if (!front || (front.id === s.focusedPaneId && front.sessionId === s.focusedSessionId)) return;
  uiStore.set({ focusedPaneId: front.id, focusedSessionId: front.sessionId });
  void SetFocusedSession(front.sessionId);
}

/** Put an open tab down beside another, in its own group or a different one. */
export function moveTerminalDrawerTab(scope: string, id: string, target: string, place: "before" | "after") {
  const layout = drawerLayout(uiStore.get(), scope);
  const next = layout && dropTabBeside(layout, id, target, place);
  if (next) showIn(scope, next, id);
}

/** Put an open tab down on a group: in it, or beside it as a group of its own. */
export function dropTerminalDrawerTab(scope: string, id: string, paneId: string, edge: DropEdge) {
  const layout = drawerLayout(uiStore.get(), scope);
  const next = layout && dropTabOnPane(layout, paneId, id, edge, drawerLeaf(id));
  if (next) showIn(scope, next, id);
}

/** Move a divider by a share of its split. Kept once it is let go of (saveDrawerLayouts). */
export function resizeDrawerSplit(scope: string, splitId: string, delta: number) {
  const s = uiStore.get();
  const layout = drawerLayout(s, scope);
  if (!layout) return;
  uiStore.set({ terminalDrawerLayouts: { ...s.terminalDrawerLayouts, [scope]: resizeSplit(layout, splitId, delta) } });
}

/** Closes tabs of a terminal's group. Their shells go on, in the list; a group left empty gives its room away. */
function closeTabs(sessionId: string, change: (layout: SplitNode, paneId: string) => SplitNode | null) {
  const now = uiStore.get();
  const scope = scopeOf(now, sessionId);
  const layout = drawerLayout(now, scope);
  const pane = findLeafBySession(layout, sessionId);
  if (!layout || !pane) return;
  const at = listLeaves(layout).findIndex((p) => p.id === pane.id);
  const next = change(layout, pane.id);
  putLayout(scope, next);
  if (now.focusedPaneId !== pane.id) return;
  const left = listLeaves(next);
  const front = left.find((p) => p.id === pane.id) ?? left[Math.min(at, left.length - 1)];
  if (next && front) showIn(scope, next, front.sessionId);
  else restoreWorkspaceFocus();
}

export const closeTerminalDrawerTab = (id: string) => closeTabs(id, (layout) => removeSessionFromTree(layout, id));

export const closeOtherTerminalDrawerTabs = (id: string) =>
  closeTabs(id, (layout, paneId) => removeOtherTabsInPane(layout, paneId, id));

export const closeTerminalDrawerTabsToRight = (id: string) =>
  closeTabs(id, (layout, paneId) => removeTabsToRightInPane(layout, paneId, id));

/** Every tab of the group it is in. */
export const closeAllTerminalDrawerTabs = (id: string) => closeTabs(id, (layout, paneId) => removeUnpinnedTabsInPane(layout, paneId));

/** Kill and permanently delete a terminal from the bottom drawer (and sidebar/layouts). */
export async function deleteDrawerTerminal(sessionId: string) {
  const scope = scopeOf(uiStore.get(), sessionId);
  closeTerminalDrawerTab(sessionId);
  await deleteSession(sessionId);

  const after = uiStore.get();
  if (drawerTerminalsForScope(after, scope).length === 0) {
    uiStore.set({ terminalDrawerOpen: false });
    restoreWorkspaceFocus();
    return;
  }
  const layout = drawerLayout(after, scope);
  const front = frontDrawerPane(layout, after.terminalDrawerPaneId);
  if (layout && front && after.terminalDrawerOpen) showIn(scope, layout, front.sessionId);
}

/**
 * Toggle the dedicated bottom terminal panel. When opening for a scope with no
 * shells yet, creates one immediately so the user lands on a live prompt.
 */
export async function toggleProjectTerminal(scopeArg?: string) {
  const s = uiStore.get();
  if (s.terminalDrawerOpen) {
    closeTerminalDrawer();
    return;
  }

  const scope = scopeArg ? drawerScopeKey(scopeArg) : resolveTerminalDrawerScope(s);
  const newest = drawerTerminalsForScope(s, scope).pop();
  if (!newest) {
    await createDrawerTerminal(scope);
    return;
  }
  // Every tab had been closed earlier: the newest shell, so it isn't blank.
  const layout = drawerLayout(s, scope) ?? drawerLeaf(newest.id);
  showIn(scope, layout, frontDrawerPane(layout, s.terminalDrawerPaneId)!.sessionId);
}

/**
 * Show a shell or script session in the bottom terminal panel.
 * Used by script runners so scripts open alongside other terminals.
 */
export async function showSessionBelow(session: SessionInfo, { focus = true }: { focus?: boolean } = {}) {
  const now = uiStore.get();
  const scope = drawerScopeKey(session.projectId);
  const more = { sessions: withSession(now, session) };
  const layout = withTab(now, scope, session.id);
  if (focus) showIn(scope, layout, session.id, more);
  else putLayout(scope, layout, { ...more, terminalDrawerOpen: true });
}
