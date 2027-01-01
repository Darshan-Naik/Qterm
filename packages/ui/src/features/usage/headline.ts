import type { AgentUsageReport, UsageWindow } from "./types.ts";

/** Plan windows from the one that resets soonest. */
const LENGTH: Record<string, number> = { session: 0, daily: 1, weekly: 2, monthly: 3 };

/** A longer window this full is what stops the agent next. */
const NEARLY_SPENT = 80;

function fullest(windows: readonly UsageWindow[]): UsageWindow | null {
  return windows.reduce<UsageWindow | null>(
    (best, w) => (!best || w.usedPercent > best.usedPercent ? w : best),
    null
  );
}

/**
 * The one window that sums up a plan: the current (shortest) one; a longer
 * one instead once it is nearly spent and fuller; and spend beyond the plan
 * only once the plan is used up. A window for one model speaks for the plan
 * only when there is nothing else. Providers that don't say what their
 * windows measure fall back to the fullest.
 */
export function headlineWindow(windows: readonly UsageWindow[] | null | undefined): UsageWindow | null {
  const all = windows ?? [];
  const extra = all.filter((w) => w.kind === "extra");
  const plan = all.filter((w) => w.kind !== "extra");
  const general = plan.filter((w) => !w.scoped);
  const pool = general.length > 0 ? general : plan;
  if (pool.length === 0) return fullest(extra);

  const spent = pool.find((w) => w.usedPercent >= 100);
  if (spent) return fullest(extra) ?? spent;

  const current = pool
    .filter((w) => w.kind && w.kind in LENGTH)
    .sort((a, b) => LENGTH[a.kind ?? ""] - LENGTH[b.kind ?? ""])[0];
  if (!current) return fullest(pool);
  const longer = fullest(pool.filter((w) => w !== current && w.usedPercent >= NEARLY_SPENT));
  return longer && longer.usedPercent > current.usedPercent ? longer : current;
}

export function hasLimits(report: AgentUsageReport): boolean {
  return (report.limits?.windows?.length ?? 0) > 0;
}

/** Whether there is anything to say: an agent never used has an empty report. */
export function hasUsage(report: AgentUsageReport): boolean {
  return hasLimits(report) || report.totals.totalTokens > 0;
}

export function reportPercent(report: AgentUsageReport): number {
  return Math.round(headlineWindow(report.limits?.windows)?.usedPercent ?? 0);
}

/**
 * Reports in the order the title bar lists them: the agent in front first,
 * then plans by how full they are, then agents that only count tokens.
 */
export function orderReports(reports: readonly AgentUsageReport[], currentId: string): AgentUsageReport[] {
  const rank = (r: AgentUsageReport) => (r.adapterId === currentId ? 0 : hasLimits(r) ? 1 : 2);
  return [...reports].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      reportPercent(b) - reportPercent(a) ||
      b.totals.totalTokens - a.totals.totalTokens
  );
}

/** Whose plan the title bar shows: the agent in front if it has one, else the fullest. */
export function primaryReport(reports: readonly AgentUsageReport[], currentId: string): AgentUsageReport | null {
  return orderReports(reports, currentId).find(hasLimits) ?? null;
}

/** A part of a whole, in whole percents. */
export function shareOf(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export type UsageTone = "ok" | "warn" | "danger";

export function usageTone(percent: number): UsageTone {
  if (percent >= 90) return "danger";
  return percent >= NEARLY_SPENT ? "warn" : "ok";
}
