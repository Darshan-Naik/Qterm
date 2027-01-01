import type { AlertKind, Housing, NotchActivity, NotchSnapshot } from "./types";

/** What the island is showing. Dormant draws nothing: it is just the housing. */
export type NotchView = "dormant" | "compact" | "alert" | "hub";

export type NotchTone = "waiting" | "running" | "done";

export const HUB_WIDTH = 412;
export const ALERT_WIDTH = 392;
/** How far the compact island reaches out on both sides of the housing together. */
const COMPACT_REACH = 116;

/** Status colours, from the app's own tokens. */
export const TONE_COLOR: Record<NotchTone, string> = {
  waiting: "var(--color-status-waiting)",
  running: "var(--color-status-running)",
  done: "var(--color-status-success)",
};

export const KIND_COLOR: Record<AlertKind, string> = {
  approval: TONE_COLOR.waiting,
  input: TONE_COLOR.waiting,
  done: TONE_COLOR.done,
  info: TONE_COLOR.running,
  error: "var(--color-status-error)",
};

const alertsOnly = (snap: NotchSnapshot) => snap.mode === "notifications";

/** How many agents want the user, whichever way it was noticed. */
export function waitingCount(snap: NotchSnapshot): number {
  return Math.max(snap.activity.waiting.length, snap.pending.length);
}

/**
 * The one thing to say about all the agents: needing the user wins, then
 * work under way in its project's colour, then what finished. Null when there
 * is nothing to say.
 */
export function headline(snap: NotchSnapshot): { tone: NotchTone; color: string; count: number } | null {
  const waiting = waitingCount(snap);
  if (waiting > 0) return { tone: "waiting", color: TONE_COLOR.waiting, count: waiting };
  if (alertsOnly(snap)) return null;
  const { running, done } = snap.activity;
  if (running.length > 0) {
    return { tone: "running", color: running[0].color || TONE_COLOR.running, count: running.length };
  }
  if (done.length > 0) return { tone: "done", color: TONE_COLOR.done, count: done.length };
  return null;
}

export function viewOf(snap: NotchSnapshot | null): NotchView {
  if (!snap) return "dormant";
  if (snap.expanded) return "hub";
  if (snap.alert) return "alert";
  return headline(snap) ? "compact" : "dormant";
}

/** The session a click on the compact island goes to. */
export function topSession(snap: NotchSnapshot): string | undefined {
  const { waiting, running, done } = snap.activity;
  const first = waiting[0] ?? snap.pending.find((a) => a.sessionId);
  if (first || alertsOnly(snap)) return first?.sessionId;
  return (running[0] ?? done[0])?.sessionId;
}

/** The groups the open list shows, most pressing first. */
export function hubGroups(snap: NotchSnapshot): { tone: NotchTone; label: string; key: keyof NotchActivity }[] {
  const groups = [
    { tone: "waiting", label: "Needs you", key: "waiting" },
    { tone: "running", label: "Running", key: "running" },
    { tone: "done", label: "Done", key: "done" },
  ] as const;
  return groups.filter((g) => snap.activity[g.key].length > 0 && (g.key === "waiting" || !alertsOnly(snap)));
}

/** The headline in words. Short: it sits in the narrow strip beside the camera. */
export function summary(snap: NotchSnapshot): string {
  const head = headline(snap);
  if (!head) return "All quiet";
  if (head.tone === "waiting") return head.count === 1 ? "1 needs you" : `${head.count} need you`;
  return `${head.count} ${head.tone}`;
}

/** The island's outline for what it shows. `contentHeight` counts only when open. */
export function shapeOf(view: NotchView, housing: Housing, contentHeight: number) {
  const { width, height } = housing;
  switch (view) {
    case "hub":
    case "alert": {
      const h = Math.max(height, contentHeight);
      const w = view === "hub" ? HUB_WIDTH : ALERT_WIDTH;
      // One line high still reads as the housing, so it keeps its corners.
      return h <= height + 2 ? { width: w, height: h, radius: 12, ear: 9 } : { width: w, height: h, radius: 22, ear: 13 };
    }
    case "compact":
      return { width: width + COMPACT_REACH, height, radius: 12, ear: 9 };
    default:
      return { width, height, radius: 10, ear: 6 };
  }
}
