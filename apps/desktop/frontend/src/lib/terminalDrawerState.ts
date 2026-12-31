import { DEFAULT_SCOPE } from "../store/defaults.ts";
import { findLeafBySession, leaf, listLeaves, pruneLayoutSessions } from "../store/splits.ts";
import type { SessionInfo, SplitLeaf, SplitNode, UIState } from "../store/types";

/** The panel's groups are panes of a tree like the workspace's, told apart from its by this. */
const DRAWER_PANE = "__terminal_drawer__";
export const TERMINAL_PANEL_CREATED_BY = "terminal-panel";
export const TERMINAL_DRAWER_HEIGHT_KEY = "qterm.terminalDrawerHeight";
export const TERMINAL_DRAWER_DEFAULT_HEIGHT = 280;
export const TERMINAL_DRAWER_MIN_HEIGHT = 140;
export const TERMINAL_DRAWER_MAX_HEIGHT = 720;
export const TERMINAL_DRAWER_LAYOUTS_KEY = "qterm.terminalDrawerLayouts";

export function isTerminalDrawerPaneId(paneId: string | null | undefined): boolean {
  return !!paneId?.startsWith(DRAWER_PANE);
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

/** A group of the panel showing `sessionId`. */
export function drawerLeaf(sessionId: string, tabs?: string[], id: string = crypto.randomUUID()): SplitLeaf {
  return { ...leaf(sessionId, tabs), id: `${DRAWER_PANE}${id}` };
}

/**
 * A scope's groups with their open tabs, without shells that are gone. Until
 * something is opened, closed or moved in it, every shell is a tab of one group.
 */
export function drawerLayout(
  s: Pick<UIState, "sessions" | "sessionAgents" | "terminalDrawerLayouts">,
  scope: string
): SplitNode | null {
  const shells = drawerTerminalsForScope(s, scope).map((x) => x.id);
  const kept = s.terminalDrawerLayouts[scope];
  if (kept !== undefined) return pruneLayoutSessions(kept, new Set(shells));
  return shells.length > 0 ? drawerLeaf(shells[shells.length - 1], shells, scope) : null;
}

/** The group worked in: what opens a terminal opens it there. */
export function frontDrawerPane(layout: SplitNode | null, paneId: string | null): SplitLeaf | null {
  const panes = listLeaves(layout);
  return panes.find((pane) => pane.id === paneId) ?? panes[0] ?? null;
}

/** What the panel kept while it was one row of tabs with one split: which tabs, the one shown, the one beside it. */
export type DrawerBeforeGroups = {
  terminalDrawerActiveId?: string | null;
  terminalDrawerSplitId?: string | null;
  terminalDrawerTabsByScope?: Record<string, string[]>;
};

/** That as groups. `size` is the share of the left side. */
export function groupsFromSplit(before: DrawerBeforeGroups, size: number): Pick<UIState, "terminalDrawerLayouts" | "terminalDrawerPaneId"> {
  const active = before.terminalDrawerActiveId ?? null;
  const beside = before.terminalDrawerSplitId ?? null;
  const layouts: UIState["terminalDrawerLayouts"] = {};
  let paneId: string | null = null;
  for (const [scope, tabs] of Object.entries(before.terminalDrawerTabsByScope ?? {})) {
    const inFront = !!active && tabs.includes(active);
    const right = inFront && beside && beside !== active && tabs.includes(beside) ? beside : null;
    const left = tabs.filter((id) => id !== right);
    if (left.length === 0) {
      layouts[scope] = null;
      continue;
    }
    const main = drawerLeaf(inFront ? active : left[left.length - 1], left);
    if (inFront) paneId = main.id;
    layouts[scope] = right
      ? { type: "split", id: crypto.randomUUID(), direction: "horizontal", size, children: [main, drawerLeaf(right)] }
      : main;
  }
  return { terminalDrawerLayouts: layouts, terminalDrawerPaneId: paneId };
}

/** The group a terminal is a tab of, in any scope. */
export function drawerPaneOf(layouts: UIState["terminalDrawerLayouts"], sessionId: string): SplitLeaf | null {
  for (const layout of Object.values(layouts)) {
    const pane = findLeafBySession(layout, sessionId);
    if (pane) return pane;
  }
  return null;
}
