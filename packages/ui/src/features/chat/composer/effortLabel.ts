const EFFORT_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

/** Effort levels come from the agent as lowercase tokens ("xhigh"). */
export function effortLabel(level: string): string {
  return EFFORT_LABELS[level] ?? (level ? level.charAt(0).toUpperCase() + level.slice(1) : "");
}
