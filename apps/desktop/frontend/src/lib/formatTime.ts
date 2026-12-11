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
  const time = date.toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
  if (sameDay) return time;
  const day = date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  return `${day}, ${time}`;
}
