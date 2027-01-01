import { isWorkingState } from "../../lib/workingStates.ts";
import type { AnimateState } from "../../store/types.ts";

/** What a row (or a group of rows) needs from the user, loudest first. */
export type RollupStatus = "waiting" | "failed" | "working" | "done";

/** One session's status bucket, or null when nothing is live. */
export function statusOfAnim(state: AnimateState | undefined): Exclude<RollupStatus, "failed"> | null {
  if (!state) return null;
  if (state === "action_required") return "waiting";
  if (state === "task_complete") return "done";
  return isWorkingState(state) ? "working" : null;
}

/** One session's status bucket, taking a failed last turn into account. */
export function statusOfSession(state: AnimateState | undefined, failed?: boolean): RollupStatus | null {
  if (state === "action_required") return "waiting";
  if (failed && !isWorkingState(state)) return "failed";
  return statusOfAnim(state);
}

/**
 * Loudest status across a set of sessions: waiting beats failed beats working beats done.
 * Loops instead of mapping so store selectors stay allocation-free.
 */
export function rollupStatus(
  anims: Readonly<Record<string, AnimateState | undefined>>,
  ids: readonly string[],
  states?: Readonly<Record<string, { failed?: boolean } | undefined>>
): RollupStatus | null {
  let best: RollupStatus | null = null;
  for (const id of ids) {
    const status = statusOfSession(anims[id], states?.[id]?.failed);
    if (status === "waiting") return "waiting";
    if (status === "failed") best = "failed";
    else if (status === "working" && best !== "failed") best = "working";
    else if (status === "done" && !best) best = "done";
  }
  return best;
}

/** How many of a set of sessions wait for the user, work and are done, in that order. */
export function statusCounts(
  anims: Readonly<Record<string, AnimateState | undefined>>,
  ids: readonly string[]
): [waiting: number, working: number, done: number] {
  const counts: [number, number, number] = [0, 0, 0];
  for (const id of ids) {
    const status = statusOfAnim(anims[id]);
    if (status) counts[status === "waiting" ? 0 : status === "working" ? 1 : 2]++;
  }
  return counts;
}

/** The orb state that draws a rolled-up status. */
export function animForStatus(status: RollupStatus): AnimateState {
  if (status === "waiting") return "action_required";
  // Drawn by the mark's own `failed`: nothing is going on.
  if (status === "failed") return "none";
  if (status === "done") return "task_complete";
  return "thinking";
}

export const ROLLUP_LABEL: Record<RollupStatus, string> = {
  failed: "Turn failed",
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
  compacting: "Compacting context",
  action_required: "Needs your input",
  task_complete: "Turn complete",
};

/**
 * What the session is doing now, for the row tooltip, with whatever it has
 * running in the background after it. Empty when idle.
 */
export function sessionStatusDetail(
  state: AnimateState | undefined,
  notice?: string,
  extra?: { failed?: boolean; background?: string }
): string {
  if (!state && !extra?.failed) return "";
  if (state === "background" && extra?.background) return extra.background;
  let detail = (state && DETAIL[state]) || "";
  if (state === "action_required" && notice?.trim()) detail = notice.trim();
  else if (state !== "action_required" && extra?.failed && !isWorkingState(state)) detail = "Turn failed";
  return [detail, extra?.background].filter(Boolean).join(" · ");
}

/** Row tooltip: the name, then the live detail after a middle dot. */
export function sessionRowTitle(name: string, detail: string): string {
  return detail ? `${name} · ${detail}` : name;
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
