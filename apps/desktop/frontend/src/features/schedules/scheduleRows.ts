import { formatNextRun } from "./format.ts";
import type { Schedule, ScheduleRun } from "./types.ts";

export type ScheduleState = "running" | "waiting" | "scheduled" | "paused";

export function scheduleState(item: Pick<Schedule, "runs" | "enabled">): ScheduleState {
  const latest: ScheduleRun | undefined = item.runs?.[0];
  if (latest?.status === "running") return "running";
  if (latest?.status === "waiting") return "waiting";
  return item.enabled ? "scheduled" : "paused";
}

/** The short hint at the end of its row. */
export function scheduleHint(item: Pick<Schedule, "runs" | "enabled" | "nextRunAt">, now: number): string {
  switch (scheduleState(item)) {
    case "running":
      return "Running";
    case "waiting":
      return "Waiting";
    case "paused":
      return "Paused";
    default:
      return formatNextRun(item.nextRunAt, now);
  }
}

/** When it last did something: its latest run, else when it was made. */
export function scheduleActivity(item: Pick<Schedule, "runs" | "lastRunAt" | "createdAt">): number {
  const latest: ScheduleRun | undefined = item.runs?.[0];
  return latest?.endedAt || latest?.startedAt || item.lastRunAt || item.createdAt || 0;
}
