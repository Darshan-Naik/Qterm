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
