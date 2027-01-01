import { cn } from "@/lib/utils";
import { hasLimits, reportPercent, usageTone } from "./headline";
import type { AgentUsageReport } from "./types";
import { USAGE_TEXT } from "./UsageWindowRow";

/** How much of an agent's plan is used, beside its name. Nothing when it has no limits. */
export function UsagePercent({ report }: { report: AgentUsageReport | undefined }) {
  if (!report || !hasLimits(report)) return null;
  const percent = reportPercent(report);
  return <span className={cn("text-meta font-medium tabular-nums", USAGE_TEXT[usageTone(percent)])}>{percent}%</span>;
}
