import type { SessionInfo } from "../../store/types.ts";
import type { Schedule } from "../schedules/types.ts";
import type { SessionNode } from "./groupProjectSessions.ts";

type Runner = Pick<Schedule, "id" | "sessionId"> & { runs?: readonly { sessionId?: string }[] };

/**
 * Whether a schedule started it for its runs. One of the user's own sessions
 * that a schedule prompts stays where it was, and so does one the user pinned.
 */
export function isScheduleRun(session: Pick<SessionInfo, "createdBy" | "pinned">): boolean {
  return session.createdBy === "schedule" && !session.pinned;
}

/** Takes the sessions the schedules run in out of a forest, to be listed under each one's row. */
export function takeScheduleRuns(
  roots: SessionNode[],
  schedules: readonly Runner[]
): { rest: SessionNode[]; under: ReadonlyMap<string, SessionNode[]> } {
  const under = new Map<string, SessionNode[]>();
  if (!schedules.length || !roots.some((node) => isScheduleRun(node.session))) return { rest: roots, under };
  const owner = new Map<string, string>();
  for (const schedule of schedules) {
    for (const id of [schedule.sessionId, ...(schedule.runs ?? []).map((run) => run.sessionId)]) {
      if (id && !owner.has(id)) owner.set(id, schedule.id);
    }
  }
  const rest: SessionNode[] = [];
  for (const node of roots) {
    const schedule = isScheduleRun(node.session) ? owner.get(node.session.id) : undefined;
    if (!schedule) rest.push(node);
    else if (under.has(schedule)) under.get(schedule)!.push(node);
    else under.set(schedule, [node]);
  }
  return { rest, under };
}
