import { backgroundDetail } from "../../lib/sessionStates.ts";
import { isWorkingState } from "../../lib/workingStates.ts";
import type { AnimateState, SessionState } from "../../store/types.ts";
import { sessionStatusDetail } from "../sidebar/sidebarStatus.ts";
import type { Team } from "./team.ts";

/** What a member is doing, said the same way in the graph, the sidebar and the header of its chat. */
export type MemberTone = "idle" | "working" | "waiting" | "failed" | "done" | "released";

export type MemberStatus = {
  tone: MemberTone;
  label: string;
  /** What its orb shows. */
  anim: AnimateState;
};

export const STATUS_COLOR: Record<MemberTone, string> = {
  idle: "var(--color-status-idle)",
  working: "var(--color-status-running)",
  waiting: "var(--color-status-waiting)",
  failed: "var(--color-status-error)",
  done: "var(--color-status-success)",
  released: "var(--color-status-idle)",
};

type Member = { sessionId: string; reportsTo?: string; state?: string };

/** The store's records of what each session's agent is doing. */
export type LiveStates = {
  paneAnimations: Readonly<Record<string, AnimateState | undefined>>;
  sessionStates: Readonly<Record<string, Pick<SessionState, "failed" | "agents" | "commands"> | undefined>>;
};

function ownStatus({ sessionId, state }: Member, live: LiveStates): MemberStatus {
  const anim = live.paneAnimations[sessionId] ?? "none";
  const now = live.sessionStates[sessionId];
  const failed = !!now?.failed && !isWorkingState(anim) && anim !== "action_required";
  if (state === "dismissed") return { tone: "released", label: "Released", anim: "none" };
  if (failed) return { tone: "failed", label: "Turn failed", anim: "none" };
  if (state === "blocked") return { tone: "waiting", label: "Blocked", anim };
  if (state === "waiting" || anim === "action_required") return { tone: "waiting", label: "Needs you", anim };
  if (isWorkingState(anim)) {
    return { tone: "working", label: sessionStatusDetail(anim, "", { background: backgroundDetail(now) }), anim };
  }
  if (state === "done" || anim === "task_complete") return { tone: "done", label: "Done", anim };
  return { tone: "idle", label: "Ready", anim };
}

/** Whether a member, or anyone it is waiting for, still has something to finish. */
function isBusy(team: Team<Member>, member: Member, live: LiveStates, seen: Set<string>): boolean {
  if (seen.has(member.sessionId)) return false;
  seen.add(member.sessionId);
  const { tone } = ownStatus(member, live);
  if (tone === "working" || tone === "waiting") return true;
  return (team.reports.get(member.sessionId) ?? []).some((m) => isBusy(team, m, live, seen));
}

/**
 * One member's status. Its agent only knows of its own turn, so one that ended
 * its turn while its reports are at it is waiting for them, not finished.
 */
export function memberStatus(team: Team<Member>, member: Member, live: LiveStates): MemberStatus {
  const own = ownStatus(member, live);
  if (own.tone !== "idle" && own.tone !== "done") return own;
  const reports = team.reports.get(member.sessionId) ?? [];
  const busy = reports.filter((m) => isBusy(team, m, live, new Set([member.sessionId]))).length;
  if (busy === 0) return own;
  return { tone: "working", label: `Waiting on ${busy} ${busy === 1 ? "teammate" : "teammates"}`, anim: "background" };
}

export const sameStatus = (a: MemberStatus, b: MemberStatus): boolean =>
  a.tone === b.tone && a.label === b.label && a.anim === b.anim;

/** The whole team's in one: whoever needs the user first, then what went wrong, then who is at work. */
export function teamTone(team: Team<Member>, live: LiveStates): Exclude<MemberTone, "released"> {
  let tone: Exclude<MemberTone, "released"> | null = null;
  for (const member of team.members) {
    const now = ownStatus(member, live).tone;
    if (now === "waiting") return "waiting";
    if (now === "released" || tone === "failed") continue;
    if (now === "failed" || now === "working") tone = now;
    else if (tone !== "working" && (tone === null || now === "idle")) tone = now;
  }
  return tone ?? "idle";
}
