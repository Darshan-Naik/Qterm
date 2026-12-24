import type { AnimateState, SessionState } from "../store/types.ts";
import { isWorkingState } from "./workingStates.ts";

// What each session's agent is doing, as the app reports it. The app owns the
// answer; this only folds a report into the store's per-session records.

/** The store records a report touches. */
export type SessionStateRecords = {
  sessionStates: Record<string, SessionState>;
  paneAnimations: Record<string, AnimateState>;
  sessionNotices: Record<string, string>;
  sessionNoticeAt: Record<string, number>;
  sessionActivityAt: Record<string, number>;
};

function withKey<T>(record: Record<string, T>, id: string, value: T | undefined): Record<string, T> {
  if (value === undefined ? !(id in record) : record[id] === value) return record;
  const next = { ...record };
  if (value === undefined) delete next[id];
  else next[id] = value;
  return next;
}

/**
 * The records after one report. A record nothing changed in keeps its identity,
 * so rows that read it don't render again.
 */
export function applySessionState<T extends SessionStateRecords>(records: T, state: SessionState): SessionStateRecords {
  const id = state.sessionId;
  const waiting = state.status === "action_required";
  // Only real agent work moves last-active: opening or resuming a session, or
  // a terminal's own notification, doesn't.
  const worked = isWorkingState(state.status) || state.blocked || state.unread;
  const at = worked && state.lastEventAt > (records.sessionActivityAt[id] ?? 0) ? state.lastEventAt : undefined;
  const gone = state.status === "none";
  return {
    sessionStates: withKey(records.sessionStates, id, gone ? undefined : state),
    paneAnimations: withKey(records.paneAnimations, id, gone ? undefined : state.status),
    sessionNotices: withKey(records.sessionNotices, id, (waiting && state.notice) || undefined),
    sessionNoticeAt: withKey(records.sessionNoticeAt, id, waiting ? state.since : undefined),
    sessionActivityAt:
      at === undefined ? records.sessionActivityAt : withKey(records.sessionActivityAt, id, at),
  };
}

/** What it has going besides its turn, for a tooltip: "2 agents and a command running". */
export function backgroundDetail(state: Pick<SessionState, "agents" | "commands"> | undefined): string {
  if (!state) return "";
  const parts: string[] = [];
  if (state.agents > 0) parts.push(state.agents === 1 ? "1 agent" : `${state.agents} agents`);
  if (state.commands > 0) parts.push(state.commands === 1 ? "1 command" : `${state.commands} commands`);
  return parts.length ? `${parts.join(" and ")} running` : "";
}
