import { Call } from "@wailsio/runtime";
import { toast } from "sonner";
import { deleteSession } from "@/lib/panes";
import { isUnbound } from "@/lib/sessions";
import { randomTerminalName } from "@/lib/terminalNames";
import {
  clampTerminalDrawerHeight,
  drawerScopeKey,
  drawerTerminalsForScope,
  openDrawerTabIds,
  removeDrawerTab,
  resolveActiveDrawerTabId,
  resolveTerminalDrawerScope,
  TERMINAL_DRAWER_HEIGHT_KEY,
  TERMINAL_DRAWER_PANE_ID,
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
  drawerScopeKey,
  drawerTerminalsForScope,
  isPanelTerminal,
  openDrawerTabIds,
  resolveActiveDrawerTabId,
  resolveTerminalDrawerScope,
  shouldAutoCloseTerminalDrawer,
  TERMINAL_DRAWER_DEFAULT_HEIGHT,
  TERMINAL_DRAWER_MAX_HEIGHT,
  TERMINAL_DRAWER_MIN_HEIGHT,
  TERMINAL_DRAWER_PANE_ID,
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
  if (cur.focusedPaneId !== TERMINAL_DRAWER_PANE_ID) return;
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

/** Focus (and reopen tab if needed) an existing terminal inside the bottom drawer. */
export function selectDrawerTerminal(sessionId: string) {
  const now = uiStore.get();
  const session = now.sessions.find((x) => x.id === sessionId);
  if (!session) return;
  const scope = drawerScopeKey(session.projectId);
  const prevTabs = openDrawerTabIds(now, scope);
  const nextTabs = prevTabs.includes(sessionId) ? prevTabs : [...prevTabs, sessionId];

  uiStore.set({
    terminalDrawerOpen: true,
    terminalDrawerActiveId: sessionId,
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

  uiStore.set({
    terminalDrawerActiveId: activeId,
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: tabs,
    },
  });

  if (activeId) {
    if (now.focusedPaneId === TERMINAL_DRAWER_PANE_ID) {
      uiStore.set({ focusedSessionId: activeId });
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
    terminalDrawerTabsByScope: {
      ...now.terminalDrawerTabsByScope,
      [scope]: [sessionId],
    },
    focusedPaneId: TERMINAL_DRAWER_PANE_ID,
    focusedSessionId: sessionId,
  });
  void SetFocusedSession(sessionId);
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

  uiStore.set({
    terminalDrawerActiveId: activeId,
    terminalDrawerTabsByScope: {
      ...before.terminalDrawerTabsByScope,
      [scope]: tabs,
    },
  });

  await deleteSession(sessionId);

  const after = uiStore.get();
  const remaining = drawerTerminalsForScope(after, scope);
  if (remaining.length === 0) {
    uiStore.set({ terminalDrawerOpen: false, terminalDrawerActiveId: null });
    restoreWorkspaceFocus();
    return;
  }

  const nextActive = resolveActiveDrawerTabId(openDrawerTabIds(after, scope), after.terminalDrawerActiveId);
  uiStore.set({ terminalDrawerActiveId: nextActive });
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
