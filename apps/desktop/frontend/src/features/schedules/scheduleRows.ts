import { formatNextRun } from "./format.ts";
import type { Schedule, ScheduleRun } from "./types.ts";

export type ScheduleState = "running" | "waiting" | "scheduled" | "paused" | "done" | "expired";

type Clocked = Pick<Schedule, "enabled"> & Partial<Pick<Schedule, "timing" | "nextRunAt" | "expiresAt">>;

/** A one-off whose time has been: there is nothing left to pause or resume. */
export function isOver(item: Clocked, now = Date.now()): boolean {
  return !item.enabled && item.timing?.kind === "once" && (item.nextRunAt ?? 0) <= now;
}

export function scheduleState(item: Pick<Schedule, "runs"> & Clocked, now = Date.now()): ScheduleState {
  const latest: ScheduleRun | undefined = item.runs?.[0];
  if (latest?.status === "running") return "running";
  if (latest?.status === "waiting") return "waiting";
  if (isOver(item, now)) return "done";
  if (item.enabled) return "scheduled";
  return item.expiresAt && item.expiresAt <= now ? "expired" : "paused";
}

/** The short hint at the end of its row. */
export function scheduleHint(
  item: Pick<Schedule, "runs" | "enabled" | "nextRunAt"> & Clocked,
  now: number
): string {
  switch (scheduleState(item, now)) {
    case "running":
      return "Running";
    case "waiting":
      return "Waiting";
    case "paused":
      return "Paused";
    case "done":
      return "Done";
    case "expired":
      return "Expired";
    default:
      return formatNextRun(item.nextRunAt, now);
  }
}

/** When it last did something: its latest run, else when it was made. */
export function scheduleActivity(item: Pick<Schedule, "runs" | "lastRunAt" | "createdAt">): number {
  const latest: ScheduleRun | undefined = item.runs?.[0];
  return latest?.endedAt || latest?.startedAt || item.lastRunAt || item.createdAt || 0;
}
