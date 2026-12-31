import { DEFAULT_SCOPE } from "../store/defaults.ts";
import type { SessionInfo, UIState } from "../store/types";

export const TERMINAL_DRAWER_PANE_ID = "__terminal_drawer__";
export const TERMINAL_DRAWER_SPLIT_PANE_ID = "__terminal_drawer_split__";
export const TERMINAL_PANEL_CREATED_BY = "terminal-panel";
export const TERMINAL_DRAWER_HEIGHT_KEY = "qterm.terminalDrawerHeight";
export const TERMINAL_DRAWER_DEFAULT_HEIGHT = 280;
export const TERMINAL_DRAWER_MIN_HEIGHT = 140;
export const TERMINAL_DRAWER_MAX_HEIGHT = 720;
export const TERMINAL_DRAWER_SPLIT_RATIO_KEY = "qterm.terminalDrawerSplitRatio";
export const TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO = 0.5;
export const TERMINAL_DRAWER_SPLIT_MIN_RATIO = 0.2;
export const TERMINAL_DRAWER_SPLIT_MAX_RATIO = 0.8;

export function isTerminalDrawerPaneId(paneId: string | null | undefined): boolean {
  return paneId === TERMINAL_DRAWER_PANE_ID || paneId === TERMINAL_DRAWER_SPLIT_PANE_ID;
}

export function clampTerminalDrawerSplitRatio(ratio: number): number {
  if (!Number.isFinite(ratio)) return TERMINAL_DRAWER_SPLIT_DEFAULT_RATIO;
  return Math.max(TERMINAL_DRAWER_SPLIT_MIN_RATIO, Math.min(TERMINAL_DRAWER_SPLIT_MAX_RATIO, ratio));
}

/** What the bars and a workspace still worth looking at take of the window. */
const REST_OF_WINDOW = 260;

/** How tall the panel may be in a window this high, so it never crushes what is above it. */
export function terminalDrawerMaxHeight(windowHeight: number): number {
  const max = Math.min(TERMINAL_DRAWER_MAX_HEIGHT, Math.floor(windowHeight * 0.72), windowHeight - REST_OF_WINDOW);
  return Math.max(TERMINAL_DRAWER_MIN_HEIGHT, max);
}

export function clampTerminalDrawerHeight(px: number, windowHeight?: number): number {
  const max = windowHeight ? terminalDrawerMaxHeight(windowHeight) : TERMINAL_DRAWER_MAX_HEIGHT;
  return Math.max(TERMINAL_DRAWER_MIN_HEIGHT, Math.min(max, Math.round(px)));
}

export function isUnboundScope(scope: string): boolean {
  return !scope || scope === "home" || scope === "quick" || scope === DEFAULT_SCOPE || scope === "__default__";
}

export function drawerScopeKey(projectId: string | null | undefined): string {
  return !projectId || isUnboundScope(projectId) ? "__default__" : projectId;
}

/** Resolve which scope (project id or Home) the bottom terminal panel belongs to. */
export function resolveTerminalDrawerScope(
  s: Pick<UIState, "sessions" | "focusedSessionId" | "activeScope" | "projects">
): string {
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (session) return drawerScopeKey(session.projectId);
  if (!isUnboundScope(s.activeScope) && s.projects.some((p) => p.id === s.activeScope)) {
    return s.activeScope;
  }
  return "__default__";
}

/**
 * True when an open terminal drawer should close automatically:
 * - the user switched to another project/scope that has no panel terminals, or
 * - the last live panel terminal in the current scope exited or was deleted.
 */
export function shouldAutoCloseTerminalDrawer(opts: {
  open: boolean;
  prevScope: string;
  prevCount: number;
  scope: string;
  count: number;
}): boolean {
  if (!opts.open || opts.count > 0) return false;
  return opts.prevScope !== opts.scope || opts.prevCount > 0;
}

/** True when a session belongs exclusively to the bottom terminal panel. */
export function isPanelTerminal(session: Pick<SessionInfo, "createdBy"> | undefined | null): boolean {
  return session?.createdBy === TERMINAL_PANEL_CREATED_BY;
}

/** A terminal owned by the bottom terminal panel in the given scope. */
export function isDrawerTerminal(
  sessionAgents: Record<string, string>,
  session: SessionInfo | undefined,
  scope: string
): session is SessionInfo {
  if (!session) return false;
  const matchesScope = isUnboundScope(scope)
    ? isUnboundScope(session.projectId)
    : session.projectId === scope;
  return (
    matchesScope &&
    isPanelTerminal(session) &&
    (session.kind || "terminal") !== "agent" &&
    !session.botId &&
    !sessionAgents[session.id]
  );
}

export function drawerTerminalsForScope(
  s: Pick<UIState, "sessions" | "sessionAgents">,
  scope: string
): SessionInfo[] {
  return s.sessions.filter((x) => isDrawerTerminal(s.sessionAgents, x, scope));
}

/**
 * Live open tab ids for a scope. When the scope has not been seeded yet, all
 * existing shells in that scope are shown as tabs; once edited (e.g. closing a
 * tab), the explicit list is preserved and pruned against live shells.
 */
export function openDrawerTabIds(
  s: Pick<UIState, "sessions" | "sessionAgents" | "terminalDrawerTabsByScope">,
  scope: string
): string[] {
  const shells = drawerTerminalsForScope(s, scope);
  const liveIds = new Set(shells.map((x) => x.id));
  const stored = s.terminalDrawerTabsByScope[scope];
  if (stored === undefined) {
    return shells.map((x) => x.id);
  }
  return stored.filter((id) => liveIds.has(id));
}

/** Resolve the active tab id for a scope, falling back to the last open tab. */
export function resolveActiveDrawerTabId(
  openTabs: string[],
  activeId: string | null
): string | null {
  if (activeId && openTabs.includes(activeId)) return activeId;
  return openTabs[openTabs.length - 1] ?? null;
}

/** Remove one tab from a scope's open tab list and pick its replacement active id. */
export function removeDrawerTab(
  openTabs: string[],
  closingId: string,
  currentActiveId: string | null
): { tabs: string[]; activeId: string | null } {
  const idx = openTabs.indexOf(closingId);
  const tabs = openTabs.filter((id) => id !== closingId);
  if (currentActiveId !== closingId) {
    return { tabs, activeId: resolveActiveDrawerTabId(tabs, currentActiveId) };
  }
  if (tabs.length === 0) return { tabs, activeId: null };
  const nextIdx = idx >= 0 ? Math.min(idx, tabs.length - 1) : tabs.length - 1;
  return { tabs, activeId: tabs[nextIdx] ?? null };
}

/** The tabs with one put down beside another. The same list when nothing moves. */
export function moveDrawerTab(tabs: string[], id: string, target: string, place: "before" | "after"): string[] {
  if (id === target || !tabs.includes(id) || !tabs.includes(target)) return tabs;
  const next = tabs.filter((x) => x !== id);
  next.splice(next.indexOf(target) + (place === "after" ? 1 : 0), 0, id);
  return next.every((x, i) => x === tabs[i]) ? tabs : next;
}

/** Resolve the live secondary split terminal id for the current drawer scope, or null. */
export function resolveDrawerSplitId(opts: {
  activeId: string | null;
  splitId: string | null | undefined;
  scopeTerminalIds: string[];
}): string | null {
  const { activeId, splitId, scopeTerminalIds } = opts;
  if (!activeId || !splitId || splitId === activeId) return null;
  return scopeTerminalIds.includes(splitId) ? splitId : null;
}
