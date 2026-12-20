import { formatNextRun } from "./format.ts";
import type { Automation } from "./types.ts";

export type SidebarAutomationLike = Pick<
  Automation,
  "id" | "projectId" | "name" | "enabled" | "nextRunAt" | "archivedAt" | "runs"
>;

export type AutomationRowState = "running" | "waiting" | "paused" | "scheduled";

/**
 * The automations a project's sidebar block lists: not archived (those live
 * in the archive), in that project, matching the search when one is given.
 * Active ones first, soonest next run first; paused ones last.
 */
export function sidebarAutomations<T extends SidebarAutomationLike>(
  list: readonly T[] | null | undefined,
  belongs: (projectId: string) => boolean,
  matches?: (name: string) => boolean
): T[] {
  return (list || [])
    .filter((a) => !a.archivedAt && belongs(a.projectId || "") && (!matches || matches(a.name)))
    .sort((a, b) => Number(b.enabled) - Number(a.enabled) || (a.nextRunAt || 0) - (b.nextRunAt || 0));
}

/** What the row shows: a run in flight wins over the schedule. */
export function automationRowState(a: Pick<Automation, "enabled" | "runs">): AutomationRowState {
  const latest = a.runs?.[0]?.status;
  if (latest === "running") return "running";
  if (latest === "waiting") return "waiting";
  return a.enabled ? "scheduled" : "paused";
}

/** The short hint at the end of the row. */
export function automationRowHint(
  a: Pick<Automation, "enabled" | "runs" | "nextRunAt">,
  now: number
): string {
  switch (automationRowState(a)) {
    case "running":
      return "Running";
    case "waiting":
      return "Waiting";
    case "paused":
      return "Paused";
    default:
      return formatNextRun(a.nextRunAt, now);
  }
}
