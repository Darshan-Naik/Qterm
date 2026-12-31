import { cn } from "@/lib/utils";
import { usageTone, type UsageTone } from "./headline";
import type { UsageWindow } from "./types";
import { UsageBar } from "./UsageBar";

export const USAGE_TEXT: Record<UsageTone, string> = {
  ok: "text-muted-foreground",
  warn: "text-status-waiting",
  danger: "text-status-error",
};

/** One limit window: its name, how much is used, and when it starts over. */
export function UsageWindowRow({ window: w }: { window: UsageWindow }) {
  const percent = Math.min(100, Math.max(0, Math.round(w.usedPercent)));
  const note = [w.detail, w.resetsAt ? `Resets ${w.resetsAt}` : null].filter(Boolean).join(" · ");
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="min-w-0 truncate font-medium text-foreground/90" title={w.label}>{w.label}</span>
        <span className={cn("shrink-0 text-meta font-medium tabular-nums", USAGE_TEXT[usageTone(percent)])}>{percent}% used</span>
      </div>
      <UsageBar percent={percent} />
      {note ? <div className="truncate text-meta text-muted-foreground">{note}</div> : null}
    </div>
  );
}
