import type { AnimateState, SessionInfo } from "../../store/types.ts";
import { compareSessions, type SessionNode } from "./groupProjectSessions.ts";
import { bucketOfAnim, loudestBucket, type InboxBucket } from "./inboxPlacement.ts";

/**
 * What the status / recent lists show at their top level: a team (its lead
 * and members inside), or a session with its sub-sessions nested under it.
 * An entry is filed by the loudest state anywhere inside it and dated by the
 * latest activity inside it.
 */

export type InboxTeamLike = {
  id: string;
  projectId?: string;
  status: string;
  leadSessionId?: string;
  members: { sessionId: string }[];
  openGate?: unknown;
};

export type InboxAutomationLike = {
  id: string;
  projectId: string;
  createdAt: number;
  runs: { status: string; startedAt: number; endedAt?: number }[];
};

export type InboxEntry<T extends InboxTeamLike = InboxTeamLike, A extends InboxAutomationLike = InboxAutomationLike> =
  | { kind: "automation"; key: string; automation: A; ids: string[]; projectId: string; pinned: false }
  | { kind: "session"; key: string; node: SessionNode; ids: string[]; projectId: string; pinned: boolean }
  | { kind: "team"; key: string; team: T; ids: string[]; projectId: string; pinned: false };

/** Sub-sessions under the session that started them; an orphan stands on its own. */
export function nestSessions(sessions: readonly SessionInfo[]): SessionNode[] {
  const byId = new Map<string, SessionNode>();
  for (const session of sessions) byId.set(session.id, { session, children: [] });
  const roots: SessionNode[] = [];
  for (const node of byId.values()) {
    const parentId = node.session.parentSessionId;
    const parent = parentId && parentId !== node.session.id ? byId.get(parentId) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  const sortNodes = (nodes: SessionNode[]) => {
    nodes.sort((a, b) => compareSessions(a.session, b.session));
    for (const n of nodes) sortNodes(n.children);
  };
  sortNodes(roots);
  return roots;
}

function nodeIds(node: SessionNode, out: string[]): string[] {
  out.push(node.session.id);
  for (const child of node.children) nodeIds(child, out);
  return out;
}

export function isTeamEnded(team: InboxTeamLike): boolean {
  return team.status === "done" || team.status === "cancelled" || team.status === "archived";
}

export function buildInboxEntries<T extends InboxTeamLike, A extends InboxAutomationLike>(
  sessions: readonly SessionInfo[],
  teams: readonly T[],
  automations: readonly A[] = []
): InboxEntry<T, A>[] {
  const out: InboxEntry<T, A>[] = [];
  for (const automation of automations) {
    const key = `automation:${automation.id}`;
    out.push({ kind: "automation", key, automation, ids: [], projectId: automation.projectId, pinned: false });
  }
  for (const team of teams) {
    if (team.status === "archived") continue;
    const ids = team.members.map((m) => m.sessionId);
    if (team.leadSessionId && !ids.includes(team.leadSessionId)) ids.unshift(team.leadSessionId);
    out.push({
      kind: "team",
      key: `team:${team.id}`,
      team,
      ids,
      projectId: team.projectId || "",
      pinned: false,
    });
  }
  for (const node of nestSessions(sessions)) {
    out.push({
      kind: "session",
      key: node.session.id,
      node,
      ids: nodeIds(node, []),
      projectId: node.session.projectId,
      pinned: !!node.session.pinned,
    });
  }
  return out;
}

/** The loudest state inside an entry. A finished team asks for nothing. */
export function entryBucket(
  entry: InboxEntry,
  anims: Readonly<Record<string, AnimateState | undefined>>
): InboxBucket {
  if (entry.kind === "automation") {
    const status = entry.automation.runs[0]?.status;
    return status === "waiting" ? "needs-you" : status === "running" ? "working" : "idle";
  }
  if (entry.kind === "team") {
    if (isTeamEnded(entry.team)) return "idle";
    if (entry.team.openGate || entry.team.status === "awaiting-approval") return "needs-you";
  }
  return loudestBucket(entry.ids.map((id) => bucketOfAnim(anims[id])));
}

/** Latest activity inside an entry; sessions never active count from when they started. */
export function entryActivity(
  entry: InboxEntry,
  activityAt: Readonly<Record<string, number | undefined>>,
  startedAt: ReadonlyMap<string, number>
): number {
  if (entry.kind === "automation") {
    const run = entry.automation.runs[0];
    return run ? run.endedAt || run.startedAt : entry.automation.createdAt;
  }
  let at = 0;
  for (const id of entry.ids) {
    const t = activityAt[id] || startedAt.get(id) || 0;
    if (t > at) at = t;
  }
  return at;
}

/** Whether an entry holds a session, for keeping the focused one in view. */
export function entryHolds(entry: InboxEntry, sessionId: string | null): boolean {
  return !!sessionId && entry.ids.includes(sessionId);
}
