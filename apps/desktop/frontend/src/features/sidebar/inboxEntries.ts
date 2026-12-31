import type { AnimateState, SessionInfo } from "../../store/types.ts";
import { scheduleActivity, scheduleState } from "../schedules/scheduleRows.ts";
import type { ScheduleRun } from "../schedules/types.ts";
import { compareSessions, type SessionNode } from "./groupProjectSessions.ts";
import { bucketOfAnim, loudestBucket, type InboxBucket } from "./inboxPlacement.ts";
import { takeScheduleRuns } from "./scheduleSessions.ts";

/**
 * What the status / recent lists show at their top level: an orchestrator (its lead
 * and members inside), a schedule with what it runs in, one extension's background runs in a
 * project, or a session with its sub-sessions nested under it.
 * An entry is filed by the loudest state anywhere inside it and dated by the
 * latest activity inside it.
 */

export type InboxOrchestratorLike = {
  id: string;
  projectId?: string;
  status: string;
  leadSessionId?: string;
  members: { sessionId: string }[];
  openGate?: unknown;
};

export type InboxScheduleLike = {
  id: string;
  projectId: string;
  sessionId?: string;
  enabled: boolean;
  runs: ScheduleRun[];
  lastRunAt?: number;
  createdAt: number;
};

type EntryBase = { key: string; ids: string[]; projectId: string; pinned: boolean };

export type InboxEntry<
  T extends InboxOrchestratorLike = InboxOrchestratorLike,
  A extends InboxScheduleLike = InboxScheduleLike,
> = EntryBase &
  (
    | { kind: "session"; node: SessionNode }
    | { kind: "orchestrator"; orchestrator: T }
    | { kind: "schedule"; schedule: A; nodes: SessionNode[] }
    | { kind: "extension"; extensionId: string; sessions: SessionInfo[] }
  );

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

export function isOrchestratorEnded(orchestrator: InboxOrchestratorLike): boolean {
  return orchestrator.status === "done" || orchestrator.status === "cancelled" || orchestrator.status === "archived";
}

export function buildInboxEntries<
  T extends InboxOrchestratorLike,
  A extends InboxScheduleLike = InboxScheduleLike,
>(sessions: readonly SessionInfo[], orchestrators: readonly T[], schedules: readonly A[] = []): InboxEntry<T, A>[] {
  const out: InboxEntry<T, A>[] = [];
  for (const orchestrator of orchestrators) {
    if (orchestrator.status === "archived") continue;
    const ids = orchestrator.members.map((m) => m.sessionId);
    if (orchestrator.leadSessionId && !ids.includes(orchestrator.leadSessionId)) ids.unshift(orchestrator.leadSessionId);
    out.push({ kind: "orchestrator", key: `orchestrator:${orchestrator.id}`, orchestrator, ids, projectId: orchestrator.projectId || "", pinned: false });
  }
  const { rest, under } = takeScheduleRuns(
    nestSessions(sessions.filter((s) => !s.background || !s.extensionId)),
    schedules
  );
  for (const schedule of schedules) {
    const nodes = under.get(schedule.id) ?? [];
    out.push({
      kind: "schedule",
      key: `schedule:${schedule.id}`,
      schedule,
      nodes,
      ids: nodes.flatMap((node) => nodeIds(node, [])),
      projectId: schedule.projectId,
      pinned: false,
    });
  }
  const runs = new Map<string, SessionInfo[]>();
  for (const s of sessions) {
    if (!s.background || !s.extensionId) continue;
    const key = `extension:${s.extensionId}:${s.projectId}`;
    runs.set(key, [...(runs.get(key) ?? []), s]);
  }
  for (const [key, own] of runs) {
    out.push({
      kind: "extension",
      key,
      extensionId: own[0].extensionId!,
      sessions: own,
      ids: own.map((s) => s.id),
      projectId: own[0].projectId,
      pinned: false,
    });
  }
  for (const node of rest) {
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

/** The loudest state inside an entry. A finished orchestrator asks for nothing. */
export function entryBucket(
  entry: InboxEntry,
  anims: Readonly<Record<string, AnimateState | undefined>>
): InboxBucket {
  if (entry.kind === "orchestrator") {
    if (isOrchestratorEnded(entry.orchestrator)) return "idle";
    if (entry.orchestrator.openGate || entry.orchestrator.status === "awaiting-approval") return "needs-you";
  }
  const inside = entry.ids.map((id) => bucketOfAnim(anims[id]));
  if (entry.kind === "schedule") {
    const state = scheduleState(entry.schedule);
    inside.push(state === "running" ? "working" : state === "waiting" ? "needs-you" : "idle");
  }
  return loudestBucket(inside);
}

/** Latest activity inside an entry; sessions never active count from when they started. */
export function entryActivity(
  entry: InboxEntry,
  activityAt: Readonly<Record<string, number | undefined>>,
  startedAt: ReadonlyMap<string, number>
): number {
  let at = entry.kind === "schedule" ? scheduleActivity(entry.schedule) : 0;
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
