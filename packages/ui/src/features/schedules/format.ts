import { formatAge } from "../sidebar/sidebarStatus.ts";
import { clock12 } from "./clock.ts";
import { cronInWords } from "./cronWords.ts";
import { WEEKDAYS, parseCronPreset } from "./timing.ts";
import type { Schedule, ScheduleRun } from "./types";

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

/** How long ago a run was: "12m ago". */
export function formatLastRun(at: number, now = Date.now()): string {
  const age = formatAge(at, now);
  return age === "now" ? "Just now" : `${age} ago`;
}

export function formatClock12(ms: number): string {
  if (!ms) return "";
  const d = new Date(ms);
  return clock12(d.getHours(), d.getMinutes());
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
  if (mins >= 60) return `${Math.floor(mins / 60)}h ${mins % 60}m`;
  return rem ? `${mins}m ${rem}s` : `${mins}m`;
}

export function runStatusLabel(status: string): string {
  switch (status) {
    case "running":
      return "Running";
    case "completed":
      return "Finished";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Stopped";
    case "skipped-busy":
      return "Skipped: the session was busy";
    case "missed":
      return "Missed: the app was closed or asleep";
    case "waiting":
      return "Waiting on you";
    default:
      return status || "Unknown";
  }
}

export function isScheduleRunning(item: Pick<Schedule, "runs">): boolean {
  const latest: ScheduleRun | undefined = item.runs?.[0];
  return latest?.status === "running" || latest?.status === "waiting";
}

type TimingLike = { kind: string; everyMinutes?: number; expr?: string; at?: number };

/** A timing in a word or two, for a row: "Daily 9:00 AM", "Every 2 hours", "Once, Jan 4, 3:00 PM". */
export function timingLabel(timing: TimingLike, now = Date.now()): string {
  if (timing.kind === "once") return `Once, ${formatRunTimestamp(timing.at ?? 0, now)}`;
  if (timing.kind === "interval") {
    const m = timing.everyMinutes || 0;
    if (m === 60) return "Every hour";
    if (m === 1440) return "Every day";
    if (m > 0 && m % 1440 === 0) return `Every ${m / 1440} days`;
    if (m > 0 && m % 60 === 0) return `Every ${m / 60} hours`;
    return `Every ${m}m`;
  }
  if (!timing.expr) return "Custom";
  const preset = parseCronPreset(timing.expr);
  if (!preset) return cronInWords(timing.expr) ?? `Cron ${timing.expr}`;
  const at = clock12(preset.hour, preset.minute);
  if (preset.preset === "daily") return `Daily ${at}`;
  if (preset.preset === "weekdays") return `Weekdays ${at}`;
  return `${WEEKDAYS[preset.weekday ?? 0].slice(0, 3)} ${at}`;
}
