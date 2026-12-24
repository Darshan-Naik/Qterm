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
export function UsageWindowRow({ window: w, roomy = false }: { window: UsageWindow; roomy?: boolean }) {
  const percent = Math.min(100, Math.max(0, Math.round(w.usedPercent)));
  const note = [w.detail, w.resetsAt ? `Resets ${w.resetsAt}` : null].filter(Boolean).join(" · ");
  return (
    <div className={roomy ? "space-y-1.5" : "space-y-1"}>
      <div className={cn("flex items-center justify-between gap-3", roomy ? "text-[13px]" : "text-[11.5px]")}>
        <span className="min-w-0 truncate text-foreground/90">{w.label}</span>
        <span className={cn("shrink-0 tabular-nums", USAGE_TEXT[usageTone(percent)])}>{percent}% used</span>
      </div>
      <UsageBar percent={percent} className={roomy ? "h-2" : undefined} />
      {note ? <div className="truncate text-[11px] text-muted-foreground">{note}</div> : null}
    </div>
  );
}
