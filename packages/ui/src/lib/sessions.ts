import { toast } from "sonner";
import {
  CreateAgentSession,
  CreateAgentSessionInDir,
  CreateAgentSessionOn,
  CreateSession,
  DefaultAdapterID,
  GetLayout,
  ListSchedules,
  ListOrchestrators,
  SaveActiveScope,
  SaveLayout,
  SetFocusedSession,
} from "../../wailsjs/go/main/App";
import { setOpenExtensionPanel } from "@/features/extensions/runtimeStore";
import {
  DEFAULT_SCOPE,
  activateTabInPane,
  collectSessionIds,
  findFirstLeaf,
  findLeafBySession,
  leaf,
  listLeaves,
  openTabInPane,
  pruneLayoutSessions,
  removeSessionFromTree,
  uiStore,
  type SessionInfo,
  type SplitNode,
} from "@/store/ui";
import { errorMessage } from "@/lib/errorMessage";
import { requestPanelFocus } from "@/lib/panelFocus";
import { pickedFromSidebar } from "@/lib/sidebars";
import { inBotSpace } from "@/lib/botSpace";
import { randomTerminalName } from "@/lib/terminalNames";
import { dismissSessionComplete } from "@/lib/sessionAnim";
import { phoneFront } from "@/lib/phoneLayout";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { isPanelTab, livePanelTabs } from "@/lib/panelTabs";
import { IN_PANEL_WINDOW, showSessionInMainWindow } from "@/lib/panelWindow";
import { isWorkspaceTab, liveWorkspaceTabIds } from "@/lib/workspaceTabs";

export { DEFAULT_SCOPE };

/** The project everything that belongs to none is filed under. */
export const HOME_PROJECT_ID = "home";

export function isUnbound(projectId: string) {
  return !projectId || projectId === HOME_PROJECT_ID || projectId === "quick" || projectId === DEFAULT_SCOPE;
}

export function scopeKey(projectId: string) {
  return isUnbound(projectId) ? DEFAULT_SCOPE : projectId;
}

/** Synchronize open right panels whenever the active project scope changes. */
export function panelUpdatesForScope(
  state: Pick<ReturnType<typeof uiStore.get>, "filesPanel" | "gitPanel">,
  nextScope: string
) {
  const home = isUnbound(nextScope);
  return {
    filesPanel: home ? null : state.filesPanel ? { projectId: nextScope } : null,
    gitPanel: home ? null : state.gitPanel ? { ...state.gitPanel, projectId: nextScope } : null,
  };
}

/** Active project/scope, always resolved (never empty). */
export function currentScope() {
  return uiStore.get().activeScope || DEFAULT_SCOPE;
}

/** Promote a preview tab to a permanent tab (e.g. on typing or clicking its tab). */
export function promotePreviewSession(sessionId?: string) {
  const cur = uiStore.get().previewSessionId;
  if (!cur) return;
  if (!sessionId || cur === sessionId) {
    uiStore.set({ previewSessionId: null });
  }
}

/** Mark which project “new session” / cwd context uses — does not touch the split tree. */
export async function setActiveScope(scope: string) {
  const next = scopeKey(scope);
  const state = uiStore.get();
  // Going to a project is going to its own checkout; pickWorktree says otherwise.
  if (state.activeCheckout) uiStore.set({ activeCheckout: null });
  if (state.activeScope === next) return;
  uiStore.set({
    activeScope: next,
    ...panelUpdatesForScope(state, next),
  });
  void SaveActiveScope(next);
}

/**
 * Load a saved layout for hydrate / explicit workspace restore.
 * Prefer this over setActiveScope when the window tree must change.
 */
export async function loadScopeLayout(scope: string) {
  uiStore.set({ activeScope: scope });
  void SaveActiveScope(scope);
  const wasInFront = phoneFront();
  const layout = (await GetLayout(scope)) as SplitNode | null;
  const keep = new Set(uiStore.get().sessions.map((s) => s.id));
  for (const id of await restorableWorkspaceTabs(layout)) keep.add(id);
  const pruned = pruneLayoutSessions(layout, keep);
  if (pruned) {
    const left = wasInFront ? findLeafBySession(pruned, wasInFront) : null;
    const first = left ?? findFirstLeaf(pruned);
    const focused = left ? wasInFront : first && first.type === "leaf" ? first.sessionId : null;
    uiStore.set({
      splitTree: left && focused ? activateTabInPane(pruned, left.id, focused) : pruned,
      previewSessionId: null,
      focusedPaneId: first?.id ?? null,
      focusedSessionId: focused,
      lastSessionId: uiStore.get().sessions.some((s) => s.id === wasInFront) ? wasInFront : firstSessionIn(pruned),
    });
    if (focused) void SetFocusedSession(focused);
    return;
  }

  // No saved panes — keep the empty workspace. Do not auto-open a session.
  uiStore.set({ splitTree: null, previewSessionId: null, focusedPaneId: null, focusedSessionId: null });
}

/** The session a restored layout's files and diffs go with, until one has been in front. */
export function firstSessionIn(tree: SplitNode | null): string | null {
  const live = new Set(uiStore.get().sessions.map((s) => s.id));
  return collectSessionIds(tree).find((id) => live.has(id)) ?? null;
}

/** The tabs that aren't sessions a restored layout keeps: those whose orchestrator, schedule or project is still there. */
export async function restorableWorkspaceTabs(layout: SplitNode | null): Promise<Iterable<string>> {
  const tabs = collectSessionIds(layout?.type ? layout : null).filter(isWorkspaceTab);
  const projects = uiStore.get().projects.map((p) => p.id);
  const panels = livePanelTabs(tabs, new Set([...projects, HOME_PROJECT_ID, DEFAULT_SCOPE]));
  const listed = tabs.filter((id) => !isPanelTab(id));
  if (!listed.length) return panels;
  try {
    const [orchestrators, schedules] = await Promise.all([ListOrchestrators(), ListSchedules()]);
    return [...panels, ...liveWorkspaceTabIds(orchestrators || [], schedules || [])];
  } catch {
    // Can't tell: keep them, and a gone one says so in its tab.
    return [...panels, ...listed];
  }
}

/** @deprecated Use setActiveScope (no layout swap) or loadScopeLayout (hydrate). */
export async function focusScope(scope: string) {
  await loadScopeLayout(scope);
}

type ShowSession = {
  /** The tab whose place it takes. */
  replaceTabId?: string;
  /** Runs the change of tabs, for one that is to be seen moving. */
  within?: (show: () => void, sessionId: string) => unknown;
};

/**
 * Open a just-created session as a new permanent tab in the focused pane (or a
 * new leaf). With `replaceTabId`, it takes that tab's place instead.
 */
async function showCreatedSession(info: SessionInfo, { replaceTabId, within }: ShowSession = {}) {
  if (within && !IN_PANEL_WINDOW) {
    void within(() => void showCreatedSession(info, { replaceTabId }), info.id);
    return info;
  }
  // Backend sorts by start time; append until sessions:changed refreshes.
  const state = uiStore.get();
  const sessions = [...state.sessions.filter((s) => s.id !== info.id), info];
  if (IN_PANEL_WINDOW) {
    uiStore.set({ sessions });
    showSessionInMainWindow(info.id);
    return info;
  }
  pickedFromSidebar();
  const layoutScope = currentScope();

  let tree = state.splitTree;
  const leaves = listLeaves(tree);
  const replacing = replaceTabId ? findLeafBySession(tree, replaceTabId) : null;
  const paneId =
    replacing?.id ??
    (state.focusedPaneId && leaves.some((l) => l.id === state.focusedPaneId)
      ? state.focusedPaneId
      : leaves[0]?.id);
  if (tree && paneId) {
    tree = openTabInPane(tree, paneId, info.id, replacing ? replaceTabId : undefined);
  } else {
    tree = leaf(info.id);
  }
  const shown = findLeafBySession(tree, info.id);
  const nextScope = scopeKey(info.projectId);
  const scopeChanged = state.activeScope !== nextScope;

  uiStore.set({
    sessions,
    activeScope: nextScope,
    ...(scopeChanged ? panelUpdatesForScope(state, nextScope) : {}),
    splitTree: tree,
    focusedPaneId: shown?.id ?? paneId ?? null,
    focusedSessionId: info.id,
  });
  if (scopeChanged) void SaveActiveScope(nextScope);
  void SetFocusedSession(info.id);
  // Asked for: the wait for it to start is no reason to leave the caret behind.
  requestPanelFocus(info.id, { force: true });
  await SaveLayout(layoutScope, tree as any);
  return info;
}

/**
 * Plain terminal in a project (or home). Explicit secondary choice.
 * Replaces the focused pane’s session. Use split actions or drag to split.
 */
export async function createTerminal(projectId: string, name?: string, cwd?: string) {
  const unbound = isUnbound(projectId);
  const project = uiStore.get().projects.find((p) => p.id === projectId);
  const dir = unbound ? "" : (cwd?.trim() || project?.path || "");
  const pid = unbound ? "" : projectId;
  const label = name || randomTerminalName(uiStore.get().sessions.map((s) => s.name));
  const sess = await CreateSession(pid, label, dir);
  return showCreatedSession({
    id: sess.id,
    name: sess.name,
    projectId: sess.projectId || "",
    cwd: sess.cwd,
    worktree: sess.worktree || undefined,
    pinned: sess.pinned,
    createdAt: sess.createdAt,
    kind: sess.kind || "terminal",
    view: "cli",
  });
}

/** Plain terminal on the default (user home) path. */
export async function createDefaultTerminal() {
  return createTerminal("");
}

/**
 * Agent session in a project (or home). Default for primary New actions.
 * Replaces the focused pane's session.
 */
export async function createAgentChat(
  projectId: string,
  opts?: ShowSession & { adapterId?: string; view?: "chat" | "cli"; cwd?: string; accountId?: string }
) {
  const pid = isUnbound(projectId) ? "" : projectId;
  let adapterID = opts?.adapterId?.trim() || "";
  if (!adapterID) {
    try {
      adapterID = (await DefaultAdapterID()) || "";
    } catch {
      adapterID = "";
    }
  }
  // Unset opens as the user's default (Settings › Providers), which main knows.
  const view = opts?.view ?? "";
  const dir = opts?.cwd?.trim() || "";
  const sess = opts?.accountId
    ? await CreateAgentSessionOn(opts.accountId, pid, "", adapterID, view, dir)
    : dir
    ? await CreateAgentSessionInDir(pid, "", adapterID, view, dir)
    : await CreateAgentSession(pid, "", adapterID, view);
  return showCreatedSession({
    id: sess.id,
    name: sess.name,
    projectId: sess.projectId || "",
    cwd: sess.cwd,
    worktree: sess.worktree || undefined,
    pinned: sess.pinned,
    createdAt: sess.createdAt,
    kind: "agent",
    view: sess.view === "cli" || sess.view === "chat" ? sess.view : view || "chat",
    adapterId: sess.adapterId || adapterID || undefined,
    accountId: sess.accountId || undefined,
    agentCli: sess.agentCli,
  }, opts);
}

/** The same for a button or a menu: one that can't be started says why. True once it is there. */
export async function startAgentChat(...args: Parameters<typeof createAgentChat>): Promise<boolean> {
  try {
    await createAgentChat(...args);
    return true;
  } catch (e) {
    toast.error(errorMessage(e, "Could not start a session"));
    return false;
  }
}

/** Agent chat on the default (user home) path. */
export async function createDefaultAgentChat() {
  return createAgentChat("");
}

/**
 * Focus an existing session in the current window layout.
 * - Already open in any pane: switches to its tab and focuses that pane.
 * - Not open + mode="preview" (default for single-click): opens in the focused
 *   pane replacing only the current preview tab (if any), keeping permanent tabs.
 * - Not open + mode="pinned": appends as a new permanent tab in the focused pane.
 */
export async function focusSession(
  sessionId: string,
  opts?: { mode?: "preview" | "pinned" }
) {
  if (IN_PANEL_WINDOW) {
    showSessionInMainWindow(sessionId);
    return;
  }
  const mode = opts?.mode ?? "pinned";
  const state = uiStore.get();
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) return;
  dismissSessionComplete(sessionId);
  // An extension's panel lies over the panes. It leaves when the focus moves,
  // which going to the session already in focus doesn't do.
  setOpenExtensionPanel(null);
  pickedFromSidebar();

  const layoutScope = currentScope();
  const nextAppMode = state.appMode === "settings" ? "workspace" : state.appMode;
  // Opening what is a bot's leaves the active project as it was.
  const shouldSyncScope = !isPanelTerminal(session) && !inBotSpace(session);
  const nextScope = shouldSyncScope ? scopeKey(session.projectId) : state.activeScope;
  const scopeChanged = shouldSyncScope && nextScope !== state.activeScope;
  const scopePatch = scopeChanged
    ? { activeScope: nextScope, ...panelUpdatesForScope(state, nextScope) }
    : {};

  if (state.splitTree) {
    const existing = findLeafBySession(state.splitTree, sessionId);
    if (existing) {
      const nextTree =
        existing.sessionId === sessionId
          ? state.splitTree
          : activateTabInPane(state.splitTree, existing.id, sessionId);
      const nextPreview =
        mode === "pinned" && state.previewSessionId === sessionId
          ? null
          : state.previewSessionId;
      uiStore.set({
        ...scopePatch,
        appMode: nextAppMode,
        splitTree: nextTree,
        previewSessionId: nextPreview,
        focusedPaneId: existing.id,
        focusedSessionId: sessionId,
          });
      if (scopeChanged) void SaveActiveScope(nextScope);
      void SetFocusedSession(sessionId);
      if (nextTree !== state.splitTree) {
        void SaveLayout(layoutScope, nextTree as any);
      }
      return;
    }

    const leaves = listLeaves(state.splitTree);
    const targetId =
      state.focusedPaneId && leaves.some((l) => l.id === state.focusedPaneId)
        ? state.focusedPaneId
        : findFirstLeaf(state.splitTree)?.id;
    if (targetId) {
      let base: SplitNode | null = state.splitTree;
      let replaceId: string | null = null;
      if (mode === "preview" && state.previewSessionId && state.previewSessionId !== sessionId) {
        const previewLeaf = findLeafBySession(base, state.previewSessionId);
        if (previewLeaf?.id === targetId) {
          replaceId = state.previewSessionId;
        } else if (previewLeaf) {
          base = removeSessionFromTree(base, state.previewSessionId);
        }
      }
      const next =
        base && listLeaves(base).some((l) => l.id === targetId)
          ? openTabInPane(base, targetId, sessionId, replaceId)
          : base
            ? openTabInPane(base, findFirstLeaf(base)!.id, sessionId)
            : leaf(sessionId);
      const shown = findLeafBySession(next, sessionId);
      uiStore.set({
        ...scopePatch,
        appMode: nextAppMode,
        splitTree: next,
        previewSessionId: mode === "preview" ? sessionId : state.previewSessionId,
        focusedPaneId: shown?.id ?? targetId,
        focusedSessionId: sessionId,
          });
      if (scopeChanged) void SaveActiveScope(nextScope);
      void SetFocusedSession(sessionId);
      void SaveLayout(layoutScope, next as any);
      return;
    }
  }

  const n = leaf(sessionId);
  uiStore.set({
    ...scopePatch,
    appMode: nextAppMode,
    splitTree: n,
    previewSessionId: mode === "preview" ? sessionId : null,
    focusedPaneId: n.id,
    focusedSessionId: sessionId,
  });
  if (scopeChanged) void SaveActiveScope(nextScope);
  void SetFocusedSession(sessionId);
  void SaveLayout(layoutScope, n as any);
}
