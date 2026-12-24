import type { Automation, AutomationRun } from "./types.ts";

/**
 * The automations a sidebar lists on rows of their own: live ones whose runs
 * have no session of their own there yet. One that continues a listed session
 * is that session's schedule, and its row says when it runs next.
 */
export function rowAutomations(automations: readonly Automation[], liveSessionIds: ReadonlySet<string>): Automation[] {
  return automations.filter(
    (a) => !a.archivedAt && !(a.sessionMode === "same" && a.sessionId && liveSessionIds.has(a.sessionId))
  );
}

export type AutomationState = "running" | "waiting" | "scheduled" | "paused";

export function automationState(item: Pick<Automation, "runs" | "enabled">): AutomationState {
  const latest: AutomationRun | undefined = item.runs?.[0];
  if (latest?.status === "running") return "running";
  if (latest?.status === "waiting") return "waiting";
  return item.enabled ? "scheduled" : "paused";
}

/** When it last did something: its latest run, else when it was made. */
export function automationActivity(item: Pick<Automation, "runs" | "lastRunAt" | "createdAt">): number {
  const latest: AutomationRun | undefined = item.runs?.[0];
  return latest?.endedAt || latest?.startedAt || item.lastRunAt || item.createdAt || 0;
}
