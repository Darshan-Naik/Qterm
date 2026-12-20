// A team's or an automation's view opens as a tab in the pane tree, beside
// session tabs, under an id no session can have. Pure helpers only, so the
// tab ids and the restore rules can be tested without the store.

export type WorkspaceTabKind = "team" | "automation";

export type WorkspaceTab = { kind: WorkspaceTabKind; id: string };

const PREFIX: Record<WorkspaceTabKind, string> = {
  team: "qterm-team:",
  automation: "qterm-automation:",
};

export function workspaceTabId(kind: WorkspaceTabKind, id: string): string {
  return `${PREFIX[kind]}${id.trim()}`;
}

export const teamTabId = (teamId: string): string => workspaceTabId("team", teamId);

export const automationTabId = (automationId: string): string =>
  workspaceTabId("automation", automationId);

/** The team or automation a tab id points at, or null for a session (or any other) tab. */
export function parseWorkspaceTab(tabId: string | null | undefined): WorkspaceTab | null {
  if (!tabId) return null;
  for (const kind of Object.keys(PREFIX) as WorkspaceTabKind[]) {
    if (!tabId.startsWith(PREFIX[kind])) continue;
    const id = tabId.slice(PREFIX[kind].length).trim();
    return id ? { kind, id } : null;
  }
  return null;
}

export function isWorkspaceTab(tabId: string | null | undefined): boolean {
  return parseWorkspaceTab(tabId) !== null;
}

type TeamLike = { id: string; archivedAt?: number; status?: string };
type AutomationLike = { id: string; archivedAt?: number };

/** A team that may hold a tab: still listed and not archived. */
export const teamHasTab = (t: TeamLike): boolean => !t.archivedAt && t.status !== "archived";

/** An automation that may hold a tab: still listed and not archived. */
export const automationHasTab = (a: AutomationLike): boolean => !a.archivedAt;

/** Tab ids a restored layout may keep for these teams and automations. */
export function liveWorkspaceTabIds(
  teams: readonly TeamLike[],
  automations: readonly AutomationLike[]
): Set<string> {
  const out = new Set<string>();
  for (const t of teams) if (t.id && teamHasTab(t)) out.add(teamTabId(t.id));
  for (const a of automations) if (a.id && automationHasTab(a)) out.add(automationTabId(a.id));
  return out;
}

/**
 * Open tabs of one kind whose target went away: archived (still listed, no
 * longer live) or deleted (listed last time, gone now). An id never listed
 * yet is left alone: a just-created team can open before the list has it.
 */
export function staleWorkspaceTabs(
  tabIds: readonly string[],
  kind: WorkspaceTabKind,
  listed: ReadonlySet<string>,
  live: ReadonlySet<string>,
  listedBefore: ReadonlySet<string> | null
): string[] {
  const out: string[] = [];
  for (const tabId of tabIds) {
    const tab = parseWorkspaceTab(tabId);
    if (!tab || tab.kind !== kind) continue;
    const archived = listed.has(tab.id) && !live.has(tab.id);
    const deleted = !listed.has(tab.id) && !!listedBefore?.has(tab.id);
    if (archived || deleted) out.push(tabId);
  }
  return out;
}

type ProjectOwned = { id: string; projectId?: string };

/**
 * `prev` (tab id → project id) with one kind's entries brought up to date from
 * its list: a live item sets its tab's project, an archived one drops it. An
 * id not listed keeps its entry: a just-opened team can show before the list
 * has it. Returns `prev` itself when nothing changed.
 */
export function withTabProjects<T extends ProjectOwned>(
  prev: Readonly<Record<string, string>>,
  kind: WorkspaceTabKind,
  items: readonly T[],
  hasTab: (item: T) => boolean
): Record<string, string> {
  let next: Record<string, string> | null = null;
  for (const item of items) {
    if (!item.id) continue;
    const tabId = workspaceTabId(kind, item.id);
    if (hasTab(item)) {
      const projectId = item.projectId || "";
      if (prev[tabId] === projectId) continue;
      next ??= { ...prev };
      next[tabId] = projectId;
    } else if (tabId in prev) {
      next ??= { ...prev };
      delete next[tabId];
    }
  }
  return next ?? (prev as Record<string, string>);
}

/** The project a tab belongs to: a session's, or a team or automation tab's. Undefined: not known. */
export function tabProjectId(
  tabId: string,
  sessions: readonly ProjectOwned[],
  tabProjects: Readonly<Record<string, string>>
): string | undefined {
  if (isWorkspaceTab(tabId)) return tabProjects[tabId];
  const session = sessions.find((s) => s.id === tabId);
  return session ? session.projectId || "" : undefined;
}
