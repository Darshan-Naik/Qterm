import { formatNextRun } from "./format.ts";
import type { Automation, AutomationRun } from "./types.ts";

export type AutomationState = "running" | "waiting" | "scheduled" | "paused";

export function automationState(item: Pick<Automation, "runs" | "enabled">): AutomationState {
  const latest: AutomationRun | undefined = item.runs?.[0];
  if (latest?.status === "running") return "running";
  if (latest?.status === "waiting") return "waiting";
  return item.enabled ? "scheduled" : "paused";
}

/** The short hint at the end of its row. */
export function automationHint(item: Pick<Automation, "runs" | "enabled" | "nextRunAt">, now: number): string {
  switch (automationState(item)) {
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
export function automationActivity(item: Pick<Automation, "runs" | "lastRunAt" | "createdAt">): number {
  const latest: AutomationRun | undefined = item.runs?.[0];
  return latest?.endedAt || latest?.startedAt || item.lastRunAt || item.createdAt || 0;
}
