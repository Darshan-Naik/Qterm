import type { Automation, AutomationRun } from "./types";

export function formatNextRun(nextRunAt: number, now = Date.now()): string {
  if (!nextRunAt) return "Not scheduled";
  const delta = nextRunAt - now;
  if (delta < -60_000) return "Due";
  if (delta < 60_000) return "Soon";
  const mins = Math.round(delta / 60_000);
  if (mins < 60) return `in ${mins}m`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `in ${hours}h`;
  const days = Math.round(hours / 24);
  return `in ${days}d`;
}

export function formatClock12(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  const h24 = d.getHours();
  const suffix = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  const mins = String(d.getMinutes()).padStart(2, "0");
  return `${h12}:${mins} ${suffix}`;
}

export function formatRunTimestamp(ms: number, now = Date.now()): string {
  if (!ms) return "";
  const d = new Date(ms);
  const ref = new Date(now);
  const sameDay =
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate();
  const clock = formatClock12(ms);
  if (sameDay) return clock;
  const month = d.toLocaleDateString("en-US", { month: "short" });
  return `${month} ${d.getDate()}, ${clock}`;
}

export function formatRunDuration(startedAt?: number, endedAt?: number): string {
  if (!startedAt || !endedAt || endedAt < startedAt) return "";
  const secs = Math.round((endedAt - startedAt) / 1000);
  if (secs < 1) return "<1s";
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return rem ? `${mins}m ${rem}s` : `${mins}m`;
}

export function runStatusLabel(status: string): string {
  switch (status) {
    case "running":
      return "Running";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Stopped";
    case "skipped-busy":
      return "Skipped (busy)";
    case "missed":
      return "Missed";
    case "waiting":
      return "Waiting";
    default:
      return status || "Unknown";
  }
}

export function isAutomationRunning(item: Pick<Automation, "runs">): boolean {
  const latest: AutomationRun | undefined = item.runs?.[0];
  return latest?.status === "running" || latest?.status === "waiting";
}

export function scheduleLabel(schedule: {
  kind: string;
  everyMinutes?: number;
  expr?: string;
}): string {
  if (schedule.kind === "interval") {
    const m = schedule.everyMinutes || 0;
    if (m === 60) return "Every hour";
    if (m === 1440) return "Every day";
    return `Every ${m}m`;
  }
  return schedule.expr ? `Cron ${schedule.expr}` : "Custom";
}
