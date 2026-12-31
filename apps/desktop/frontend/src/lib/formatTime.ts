/** "3:07 PM", whatever the system is set to: some locales write "pm", or lead with it. */
export function formatClock(ts: number | Date): string {
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
}

/** 12-hour clock with quiet relative labels for recent times. */

export function formatTime(ts: number | Date, now = Date.now()): string {
  const date = typeof ts === "number" ? new Date(ts) : ts;
  const ms = date.getTime();
  if (!Number.isFinite(ms)) return "";
  const delta = now - ms;
  if (delta >= 0 && delta < 60_000) return "Just now";
  if (delta >= 0 && delta < 3_600_000) {
    const m = Math.round(delta / 60_000);
    return `${m}m ago`;
  }
  const sameDay =
    date.getFullYear() === new Date(now).getFullYear() &&
    date.getMonth() === new Date(now).getMonth() &&
    date.getDate() === new Date(now).getDate();
  const time = formatClock(date);
  if (sameDay) return time;
  return formatDateTime(date);
}

/** When exactly, for a tooltip: "Aug 5, 3:07 PM". */
export function formatDateTime(ts: number | Date): string {
  const day = new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${day}, ${formatClock(ts)}`;
}

/** When a message was said: the time alone today, with its date before that. */
export function formatMessageTime(ts: number, now = Date.now()): string {
  const d = new Date(ts);
  const n = new Date(now);
  const sameDay = d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  return sameDay ? formatClock(d) : formatDateTime(d);
}

/** A running clock: "42s", "3m", "3m 5s". */
export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}
