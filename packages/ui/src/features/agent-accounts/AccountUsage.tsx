import { headlineWindow, usageTone } from "@/features/usage/headline";
import type { UsageLimits } from "@/features/usage/types";
import { UsageBar } from "@/features/usage/UsageBar";
import { USAGE_TEXT } from "@/features/usage/UsageWindowRow";
import { cn } from "@/lib/utils";

/** How much of an account's plan is used, in a few characters. Nothing when it isn't known. */
export function AccountUsage({ limits, className }: { limits: UsageLimits | null | undefined; className?: string }) {
  const window = headlineWindow(limits?.windows);
  if (!window) return null;
  const percent = Math.round(window.usedPercent);
  const title = `${window.label}: ${percent}% used${window.resetsAt ? `, resets ${window.resetsAt}` : ""}`;
  return (
    <span title={title} className={cn("inline-flex shrink-0 items-center gap-1.5 text-meta tabular-nums", className)}>
      <UsageBar percent={percent} className="w-7" />
      <span className={USAGE_TEXT[usageTone(percent)]}>{percent}%</span>
    </span>
  );
}
