import type { UsageWindow, UsageWindowKind } from "./types";

/**
 * A window this full is close to its cap: it gets the warning tone, and a
 * longer window this full is what stops the agent next.
 */
export const USAGE_WARN_PERCENT = 80;

const RANK: Record<Exclude<UsageWindowKind, "extra">, number> = {
  session: 0,
  daily: 1,
  weekly: 2,
  monthly: 3,
};

function fullest(windows: UsageWindow[]): UsageWindow | null {
  let best: UsageWindow | null = null;
  for (const w of windows) if (!best || w.usedPercent > best.usedPercent) best = w;
  return best;
}

/**
 * The one window that sums up an agent's limits: the current (shortest) plan
 * window; a longer one instead once it's nearly spent and fuller; and extra
 * usage only once the plan is spent. Untagged windows fall back to the fullest.
 */
export function headlineWindow(windows: UsageWindow[] | null | undefined): UsageWindow | null {
  if (!windows || windows.length === 0) return null;
  const extra: UsageWindow[] = [];
  const plan: UsageWindow[] = [];
  for (const w of windows) (w.kind === "extra" ? extra : plan).push(w);
  // Per-model windows never speak for the plan while an account-wide one exists.
  const general = plan.filter((w) => !w.scoped);
  const pool = general.length > 0 ? general : plan;
  if (pool.length === 0) return fullest(extra);

  const spent = pool.find((w) => w.usedPercent >= 100);
  if (spent) return fullest(extra) ?? spent;

  let current: UsageWindow | null = null;
  let currentRank = Infinity;
  for (const w of pool) {
    if (!w.kind || w.kind === "extra" || RANK[w.kind] >= currentRank) continue;
    current = w;
    currentRank = RANK[w.kind];
  }
  if (!current) return fullest(pool);
  const longer = fullest(pool.filter((w) => w !== current && w.usedPercent >= USAGE_WARN_PERCENT));
  return longer && longer.usedPercent > current.usedPercent ? longer : current;
}
