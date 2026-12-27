/**
 * Effort levels as the agents name them, least first. Each model takes some of
 * these, so one picked for one model may not exist on the next. Go has the same
 * rule (internal/chat/effort.go).
 */
const EFFORT_ORDER = ["off", "none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"];

const MIDDLE = EFFORT_ORDER.indexOf("medium");

function rankOf(level: string): number {
  const rank = EFFORT_ORDER.indexOf(level);
  // An agent's own name for a level says nothing of where it stands.
  return rank < 0 ? MIDDLE : rank;
}

/**
 * The level to carry on at with another model: the same one, or the nearest it
 * has. Of two as near it is the lower, so it never costs more than was asked
 * for. Undefined only for a model with no levels.
 */
export function nearestEffort(wanted: string, levels: readonly string[] = []): string | undefined {
  if (levels.includes(wanted)) return wanted;
  const target = rankOf(wanted);
  // One that says where it stands, before one that doesn't ("default").
  const named = levels.filter((level) => EFFORT_ORDER.includes(level));
  let best: string | undefined;
  for (const level of named.length > 0 ? named : levels) {
    if (best === undefined) {
      best = level;
      continue;
    }
    const closer = Math.abs(rankOf(level) - target) - Math.abs(rankOf(best) - target);
    if (closer < 0 || (closer === 0 && rankOf(level) < rankOf(best))) best = level;
  }
  return best;
}
