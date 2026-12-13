import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { deleteSession } from "@/lib/panes";
import { isUnbound } from "@/lib/sessions";
import { randomTerminalName } from "@/lib/terminalNames";
import {
  clampTerminalDrawerHeight,
  clampTerminalDrawerSplitRatio,
  drawerScopeKey,
  drawerTerminalsForScope,
  isTerminalDrawerPaneId,
  openDrawerTabIds,
  removeDrawerTab,
  resolveActiveDrawerTabId,
  resolveDrawerSplitId,
  resolveTerminalDrawerScope,
  TERMINAL_DRAWER_HEIGHT_KEY,
  TERMINAL_DRAWER_PANE_ID,
  TERMINAL_DRAWER_SPLIT_PANE_ID,
  TERMINAL_PANEL_CREATED_BY,
} from "@/lib/terminalDrawerState";
import {
  listLeaves,
  uiStore,
  type SessionInfo,
  type UIState,
} from "@/store/ui";
import { RenameSession, SetFocusedSession } from "../../wailsjs/go/main/App";

export {
  clampTerminalDrawerHeight,
  clampTerminalDrawerSplitRatio,
  drawerScopeKey,
  drawerTerminalsForScope,
  isPanelTerminal,
  isTerminalDrawerPaneId,
  openDrawerTabIds,
  resolveActiveDrawerTabId,
  resolveDrawerSplitId,
  resolveTerminalDrawerScope,
  shouldAutoCloseTerminalDrawer,
  TERMINAL_DRAWER_DEFAULT_HEIGHT,
  TERMINAL_DRAWER_MAX_HEIGHT,
  TERMINAL_DRAWER_MIN_HEIGHT,
  TERMINAL_DRAWER_PANE_ID,
  TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO,
  TERMINAL_DRAWER_SPLIT_MAX_RATIO,
  TERMINAL_DRAWER_SPLIT_MIN_RATIO,
  TERMINAL_DRAWER_SPLIT_PANE_ID,
  TERMINAL_DRAWER_SPLIT_RATIO_KEY,
  TERMINAL_PANEL_CREATED_BY,
} from "@/lib/terminalDrawerState";

type CreatedPanelTerminalDTO = {
  id: string;
  name: string;
  projectId?: string;
  cwd: string;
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

export function setTerminalDrawerHeight(px: number) {
  const clamped = clampTerminalDrawerHeight(
    px,
    typeof window !== "undefined" ? window.innerHeight : undefined
  );
  uiStore.set({ terminalDrawerHeight: clamped });
  try {
    window.localStorage.setItem(TERMINAL_DRAWER_HEIGHT_KEY, String(clamped));
  } catch {
    // ignore storage errors
  }
}

/** Restore focus to a live pane in the main workspace when the drawer closes or empties. */
function restoreWorkspaceFocus() {
  const cur = uiStore.get();
  if (!isTerminalDrawerPaneId(cur.focusedPaneId)) return;
  const leaves = listLeaves(cur.splitTree);
  const target = leaves[0] ?? null;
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

/** Create a fresh plain shell in the given scope (or active scope) and open it in the drawer. */
export async function createDrawerTerminal(scopeArg?: string): Promise<SessionInfo> {
  const s = uiStore.get();
  const scope = scopeArg ? drawerScopeKey(scopeArg) : resolveTerminalDrawerScope(s);
  const unbound = isUnbound(scope);
  const project = unbound ? undefined : s.projects.find((p) => p.id === scope);
  const name = randomTerminalName(s.sessions.map((x) => x.name));
  const info = await createPanelTerminalSession(unbound ? "" : scope, name, project?.path || "");

  // Re-read after await so concurrent state updates are preserved.
  const now = uiStore.get();
  const sessions = now.sessions.some((x) => x.id === info.id)
    ? now.sessions
    : [...now.sessions, info];
  const prevTabs = openDrawerTabIds(now, scope);
  const nextTabs = prevTabs.includes(info.id) ? prevTabs : [...prevTabs, info.id];

  uiStore.set({
    sessions,
    terminalDrawerOpen: true,
    terminalDrawerActiveId: info.id,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: nextTabs,
    },
    focusedPaneId: TERMINAL_DRAWER_PANE_ID,
    focusedSessionId: info.id,
  });
  void SetFocusedSession(info.id);
  return info;
}

/** Spawn a new panel terminal and open it side-by-side in the right split pane of the bottom drawer. */
export async function splitDrawerTerminal(scopeArg?: string): Promise<SessionInfo> {
  const s = uiStore.get();
  const scope = scopeArg ? drawerScopeKey(scopeArg) : resolveTerminalDrawerScope(s);
  const unbound = isUnbound(scope);
  const project = unbound ? undefined : s.projects.find((p) => p.id === scope);
  const name = randomTerminalName(s.sessions.map((x) => x.name));
  const info = await createPanelTerminalSession(unbound ? "" : scope, name, project?.path || "");

  const now = uiStore.get();
  const sessions = now.sessions.some((x) => x.id === info.id)
    ? now.sessions
    : [...now.sessions, info];
  const prevTabs = openDrawerTabIds(now, scope);
  const nextTabs = prevTabs.includes(info.id) ? prevTabs : [...prevTabs, info.id];
  const primaryId = resolveActiveDrawerTabId(prevTabs, now.terminalDrawerActiveId);

  if (!primaryId || primaryId === info.id) {
    uiStore.set({
      sessions,
      terminalDrawerOpen: true,
      terminalDrawerActiveId: info.id,
      terminalDrawerSplitId: null,
      terminalDrawerTabsByScope: {
        ...now.terminalDrawerTabsByScope,
        [scope]: nextTabs,
      },
      focusedPaneId: TERMINAL_DRAWER_PANE_ID,
      focusedSessionId: info.id,
    });
  } else {
    uiStore.set({
      sessions,
      terminalDrawerOpen: true,
      terminalDrawerActiveId: primaryId,
      terminalDrawerSplitId: info.id,
      terminalDrawerTabsByScope: {
        ...now.terminalDrawerTabsByScope,
        [scope]: nextTabs,
      },
      focusedPaneId: TERMINAL_DRAWER_SPLIT_PANE_ID,
      focusedSessionId: info.id,
    });
  }
  void SetFocusedSession(info.id);
  return info;
}

/** Close the secondary side-by-side split pane in the bottom drawer without killing its PTY. */
export function closeDrawerSplit() {
  const now = uiStore.get();
  if (!now.terminalDrawerSplitId) return;
  const activeId = now.terminalDrawerActiveId;
  const wasSplitFocused = now.focusedPaneId === TERMINAL_DRAWER_SPLIT_PANE_ID;
  uiStore.set({
    terminalDrawerSplitId: null,
    ...(wasSplitFocused && activeId
      ? { focusedPaneId: TERMINAL_DRAWER_PANE_ID, focusedSessionId: activeId }
      : {}),
  });
  if (wasSplitFocused) {
    if (activeId) void SetFocusedSession(activeId);
    else restoreWorkspaceFocus();
  }
}

/** Focus (and reopen tab if needed) an existing terminal inside the bottom drawer. */
export function selectDrawerTerminal(sessionId: string) {
  const now = uiStore.get();
  const session = now.sessions.find((x) => x.id === sessionId);
  if (!session) return;
  const scope = drawerScopeKey(session.projectId);
  const prevTabs = openDrawerTabIds(now, scope);
  const nextTabs = prevTabs.includes(sessionId) ? prevTabs : [...prevTabs, sessionId];
  const scopeIds = drawerTerminalsForScope(now, scope).map((t) => t.id);
  const liveSplitId = resolveDrawerSplitId({
    activeId: resolveActiveDrawerTabId(nextTabs, now.terminalDrawerActiveId),
    splitId: now.terminalDrawerSplitId,
    scopeTerminalIds: scopeIds,
  });

  // Clicking the terminal already shown in the right split focuses that split pane directly.
  if (liveSplitId === sessionId) {
    uiStore.set({
      terminalDrawerOpen: true,
      terminalDrawerTabsByScope: {
        ...now.terminalDrawerTabsByScope,
        [scope]: nextTabs,
      },
      focusedPaneId: TERMINAL_DRAWER_SPLIT_PANE_ID,
      focusedSessionId: sessionId,
    });
    void SetFocusedSession(sessionId);
    return;
  }

  uiStore.set({
    terminalDrawerOpen: true,
    terminalDrawerActiveId: sessionId,
    ...(now.terminalDrawerSplitId === sessionId ? { terminalDrawerSplitId: null } : {}),
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: nextTabs,
    },
    focusedPaneId: TERMINAL_DRAWER_PANE_ID,
    focusedSessionId: sessionId,
  });
  void SetFocusedSession(sessionId);
}

/** Close a single tab in the bottom drawer without killing its PTY (remains in the rail). */
export function closeTerminalDrawerTab(sessionId: string) {
  const now = uiStore.get();
  const session = now.sessions.find((x) => x.id === sessionId);
  const scope = session ? drawerScopeKey(session.projectId) : resolveTerminalDrawerScope(now);
  const currentTabs = openDrawerTabIds(now, scope);
  const { tabs, activeId } = removeDrawerTab(currentTabs, sessionId, now.terminalDrawerActiveId);
  const clearSplit =
    now.terminalDrawerSplitId === sessionId ||
    !activeId ||
    now.terminalDrawerSplitId === activeId;
  const nextSplitId = clearSplit ? null : (now.terminalDrawerSplitId ?? null);

  uiStore.set({
    terminalDrawerActiveId: activeId,
    terminalDrawerSplitId: nextSplitId,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: tabs,
    },
  });

  if (activeId) {
    if (
      now.focusedPaneId === TERMINAL_DRAWER_PANE_ID ||
      (now.focusedPaneId === TERMINAL_DRAWER_SPLIT_PANE_ID && clearSplit)
    ) {
      uiStore.set({ focusedPaneId: TERMINAL_DRAWER_PANE_ID, focusedSessionId: activeId });
      void SetFocusedSession(activeId);
    }
  } else {
    restoreWorkspaceFocus();
  }
}

/** Close every other tab in the same scope's drawer tab bar (PTYs stay alive in the rail). */
export function closeOtherTerminalDrawerTabs(sessionId: string) {
  const now = uiStore.get();
  const session = now.sessions.find((x) => x.id === sessionId);
  if (!session) return;
  const scope = drawerScopeKey(session.projectId);
  uiStore.set({
    terminalDrawerActiveId: sessionId,
    terminalDrawerSplitId: null,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: [sessionId],
    },
    focusedPaneId: TERMINAL_DRAWER_PANE_ID,
    focusedSessionId: sessionId,
  });
  void SetFocusedSession(sessionId);
}

/** Close every tab to the right of `sessionId` in the same scope's drawer tab bar (PTYs stay alive). */
export function closeTerminalDrawerTabsToRight(sessionId: string) {
  const now = uiStore.get();
  const session = now.sessions.find((x) => x.id === sessionId);
  const scope = session ? drawerScopeKey(session.projectId) : resolveTerminalDrawerScope(now);
  const currentTabs = openDrawerTabIds(now, scope);
  const idx = currentTabs.indexOf(sessionId);
  if (idx < 0 || idx >= currentTabs.length - 1) return;
  const nextTabs = currentTabs.slice(0, idx + 1);
  const nextActive = resolveActiveDrawerTabId(nextTabs, now.terminalDrawerActiveId);
  const splitDropped =
    !!now.terminalDrawerSplitId &&
    (!nextTabs.includes(now.terminalDrawerSplitId) || now.terminalDrawerSplitId === nextActive);
  const nextSplitId = splitDropped ? null : (now.terminalDrawerSplitId ?? null);
  const refocusPrimary =
    nextActive &&
    (now.focusedPaneId === TERMINAL_DRAWER_PANE_ID ||
      (now.focusedPaneId === TERMINAL_DRAWER_SPLIT_PANE_ID && splitDropped));

  uiStore.set({
    terminalDrawerActiveId: nextActive,
    terminalDrawerSplitId: nextSplitId,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: nextTabs,
    },
    ...(refocusPrimary
      ? { focusedPaneId: TERMINAL_DRAWER_PANE_ID, focusedSessionId: nextActive }
      : {}),
  });
  if (refocusPrimary) {
    void SetFocusedSession(nextActive);
  }
}

/** Close every open tab in the given scope's drawer tab bar (PTYs stay alive in the rail). */
export function closeAllTerminalDrawerTabs(scopeArg?: string) {
  const now = uiStore.get();
  const scope = scopeArg ? drawerScopeKey(scopeArg) : resolveTerminalDrawerScope(now);
  uiStore.set({
    terminalDrawerActiveId: null,
    terminalDrawerSplitId: null,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: [],
    },
  });
  restoreWorkspaceFocus();
}

/** Rename a terminal shown in the bottom drawer. */
export async function renameDrawerTerminal(sessionId: string, nextName: string) {
  const trimmed = nextName.trim();
  if (!trimmed) return;
  const current = uiStore.get().sessions.find((x) => x.id === sessionId);
  if (!current || current.name === trimmed) return;
  try {
    await RenameSession(sessionId, trimmed);
    uiStore.set({
      sessions: uiStore.get().sessions.map((s) => (s.id === sessionId ? { ...s, name: trimmed } : s)),
    });
  } catch (e) {
    toast.error(String((e as { message?: string })?.message || e || "Could not rename terminal"));
  }
}

/** Kill and permanently delete a terminal from the bottom drawer (and sidebar/layouts). */
export async function deleteDrawerTerminal(sessionId: string) {
  const before = uiStore.get();
  const session = before.sessions.find((x) => x.id === sessionId);
  const scope = session ? drawerScopeKey(session.projectId) : resolveTerminalDrawerScope(before);
  const currentTabs = openDrawerTabIds(before, scope);
  const { tabs, activeId } = removeDrawerTab(currentTabs, sessionId, before.terminalDrawerActiveId);
  const clearBeforeSplit =
    before.terminalDrawerSplitId === sessionId ||
    !activeId ||
    before.terminalDrawerSplitId === activeId;

  uiStore.set({
    terminalDrawerActiveId: activeId,
    terminalDrawerSplitId: clearBeforeSplit ? null : (before.terminalDrawerSplitId ?? null),
    terminalDrawerTabsByScope: {
      ...before.terminalDrawerTabsByScope,
      [scope]: tabs,
    },
  });

  await deleteSession(sessionId);

  const after = uiStore.get();
  const remaining = drawerTerminalsForScope(after, scope);
  if (remaining.length === 0) {
    uiStore.set({
      terminalDrawerOpen: false,
      terminalDrawerActiveId: null,
      terminalDrawerSplitId: null,
    });
    restoreWorkspaceFocus();
    return;
  }

  const nextActive = resolveActiveDrawerTabId(openDrawerTabIds(after, scope), after.terminalDrawerActiveId);
  const nextSplit = resolveDrawerSplitId({
    activeId: nextActive,
    splitId: after.terminalDrawerSplitId,
    scopeTerminalIds: remaining.map((t) => t.id),
  });
  uiStore.set({ terminalDrawerActiveId: nextActive, terminalDrawerSplitId: nextSplit });
  if (nextActive && after.terminalDrawerOpen) {
    uiStore.set({ focusedPaneId: TERMINAL_DRAWER_PANE_ID, focusedSessionId: nextActive });
    void SetFocusedSession(nextActive);
  }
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
  const shells = drawerTerminalsForScope(s, scope);
  if (shells.length === 0) {
    await createDrawerTerminal(scope);
    return;
  }

  let tabs = openDrawerTabIds(s, scope);
  if (tabs.length === 0) {
    // Every tab had been closed earlier; reopen the newest shell so opening the drawer isn't blank.
    tabs = [shells[shells.length - 1].id];
  }
  const activeId = resolveActiveDrawerTabId(tabs, s.terminalDrawerActiveId);

  uiStore.set({
    terminalDrawerOpen: true,
    terminalDrawerActiveId: activeId,
    terminalDrawerTabsByScope: {
      ...s.terminalDrawerTabsByScope,
      [scope]: tabs,
    },
    ...(activeId
      ? { focusedPaneId: TERMINAL_DRAWER_PANE_ID, focusedSessionId: activeId }
      : {}),
  });
  if (activeId) void SetFocusedSession(activeId);
}

/**
 * Show a shell or script session in the bottom terminal panel.
 * Used by script runners so scripts open alongside other terminals.
 */
export async function showSessionBelow(session: SessionInfo) {
  const now = uiStore.get();
  const scope = drawerScopeKey(session.projectId);
  const sessions = now.sessions.some((x) => x.id === session.id)
    ? now.sessions
    : [...now.sessions, session];
  const prevTabs = openDrawerTabIds({ ...now, sessions }, scope);
  const nextTabs = prevTabs.includes(session.id) ? prevTabs : [...prevTabs, session.id];

  uiStore.set({
    sessions,
    terminalDrawerOpen: true,
    terminalDrawerActiveId: session.id,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: nextTabs,
    },
    focusedPaneId: TERMINAL_DRAWER_PANE_ID,
    focusedSessionId: session.id,
  });
  void SetFocusedSession(session.id);
}
