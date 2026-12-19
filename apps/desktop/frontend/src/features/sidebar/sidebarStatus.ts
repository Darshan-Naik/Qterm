import type { AnimateState } from "../../store/types.ts";

/** What a row (or a group of rows) needs from the user, loudest first. */
export type RollupStatus = "waiting" | "working" | "done";

const WORKING: ReadonlySet<AnimateState> = new Set([
  "thinking",
  "searching",
  "tool_use",
  "editing",
  "running",
  "background",
  "connecting",
]);

/** One session's status bucket, or null when nothing is live. */
export function statusOfAnim(state: AnimateState | undefined): RollupStatus | null {
  if (!state) return null;
  if (state === "action_required") return "waiting";
  if (state === "task_complete") return "done";
  return WORKING.has(state) ? "working" : null;
}

/**
 * Whether a hook state is the agent actually doing something. Launch
 * (`idle`) and exit (`none`) aren't, so opening or resuming a session leaves
 * its last-active time alone.
 */
export function isAgentActivity(state: AnimateState | undefined): boolean {
  return statusOfAnim(state) !== null;
}

/**
 * Loudest status across a set of sessions: waiting beats working beats done.
 * Loops instead of mapping so store selectors stay allocation-free.
 */
export function rollupStatus(
  anims: Readonly<Record<string, AnimateState | undefined>>,
  ids: readonly string[]
): RollupStatus | null {
  let best: RollupStatus | null = null;
  for (const id of ids) {
    const status = statusOfAnim(anims[id]);
    if (status === "waiting") return "waiting";
    if (status === "working") best = "working";
    else if (status === "done" && !best) best = "done";
  }
  return best;
}

/** The orb state that draws a rolled-up status. */
export function animForStatus(status: RollupStatus): AnimateState {
  if (status === "waiting") return "action_required";
  if (status === "done") return "task_complete";
  return "thinking";
}

export const ROLLUP_LABEL: Record<RollupStatus, string> = {
  waiting: "Needs your input",
  working: "Working",
  done: "Turn complete",
};

const DETAIL: Partial<Record<AnimateState, string>> = {
  thinking: "Thinking",
  searching: "Searching",
  tool_use: "Using a tool",
  editing: "Editing",
  running: "Running command",
  background: "Working in the background",
  connecting: "Connecting",
  action_required: "Needs your input",
  task_complete: "Turn complete",
};

/** What the agent is doing now, for the row tooltip. Empty when idle. */
export function sessionStatusDetail(state: AnimateState | undefined, notice?: string): string {
  if (!state) return "";
  if (state === "action_required" && notice?.trim()) return notice.trim();
  return DETAIL[state] ?? "";
}

/** Row tooltip: the name, then the live detail after a middle dot. */
export function sessionRowTitle(name: string, detail: string): string {
  return detail ? `${name} · ${detail}` : name;
}

/** Text colour class for a row that needs attention. */
export function statusTextClass(status: RollupStatus | null): string {
  if (status === "waiting") {
    return "text-[color:var(--color-status-waiting)] hover:text-[color:var(--color-status-waiting)]";
  }
  if (status === "done") {
    return "text-[color:var(--color-status-success)] hover:text-[color:var(--color-status-success)]";
  }
  return "";
}

/**
 * Latest activity across sessions, in epoch ms. Falls back to each session's
 * start time so a quiet session still dates its row.
 */
export function latestActivity(
  sessions: readonly { id: string; createdAt?: string }[],
  activity: Readonly<Record<string, number | undefined>>
): number {
  let best = 0;
  for (const s of sessions) {
    const at = activity[s.id] || (s.createdAt ? Date.parse(s.createdAt) : 0);
    if (Number.isFinite(at) && at > best) best = at;
  }
  return best;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Short age for a row tail ("now", "5m", "3h", "2d", "4w", "6mo", "2y"). */
export function formatAge(at: number, now: number): string {
  if (!at || !Number.isFinite(at)) return "";
  const delta = now - at;
  if (delta < 45_000) return "now";
  if (delta < HOUR) return `${Math.max(1, Math.floor(delta / MINUTE))}m`;
  if (delta < DAY) return `${Math.max(1, Math.floor(delta / HOUR))}h`;
  if (delta < 14 * DAY) return `${Math.max(1, Math.floor(delta / DAY))}d`;
  if (delta < 60 * DAY) return `${Math.max(1, Math.floor(delta / (7 * DAY)))}w`;
  const months = Math.floor(delta / (30 * DAY));
  if (months < 24) return `${Math.max(1, months)}mo`;
  return `${Math.max(1, Math.floor(months / 12))}y`;
}
