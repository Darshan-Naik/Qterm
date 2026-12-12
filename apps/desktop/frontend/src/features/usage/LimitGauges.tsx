import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { agoLabel } from "./format";
import type { UsageLimits } from "./types";

type LimitGaugesProps = {
  limits: UsageLimits;
  fetchedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
};

/** Live or recent rate-limit gauges with warning/danger thresholds and refresh footer. */
export function LimitGauges({ limits, fetchedAt, refreshing, onRefresh }: LimitGaugesProps) {
  if (!limits.windows.length && !limits.note) return null;
  return (
    <div className="space-y-4 rounded-lg border border-border/50 bg-background/40 px-4 py-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-foreground/90">Usage limits</span>
        <span className="text-[10.5px] text-muted-foreground">{limits.source}</span>
      </div>
      {limits.note ? (
        <p className="text-[11.5px] leading-relaxed text-muted-foreground">{limits.note}</p>
      ) : null}
      {limits.windows.length > 0 ? (
        <div className="space-y-4">
          {limits.windows.map((w) => {
            const pct = Math.min(100, Math.max(0, Math.round(w.usedPercent)));
            const danger = pct >= 90;
            const warn = pct >= 70;
            const sub = [w.detail, w.resetsAt ? `Resets ${w.resetsAt}` : null]
              .filter(Boolean)
              .join(" · ");
            return (
              <div key={w.label} className="space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-[13px] font-medium text-foreground/90">
                    {w.label}
                  </span>
                  <span className="shrink-0 text-[12px] tabular-nums text-muted-foreground">
                    {pct}% used
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-border/50">
                  <div
                    className={cn(
                      "h-full rounded-full transition-[width] duration-300",
                      danger ? "bg-red-500" : warn ? "bg-amber-500" : "bg-blue-500"
                    )}
                    style={{ width: `${Math.max(2, pct)}%` }}
                  />
                </div>
                {sub ? <div className="text-[11px] text-muted-foreground">{sub}</div> : null}
              </div>
            );
          })}
        </div>
      ) : null}
      <div className="flex items-center gap-2 border-t border-border/40 pt-2.5 text-[11px] text-muted-foreground">
        <button
          type="button"
          onClick={onRefresh}
          disabled={refreshing}
          className="inline-flex cursor-pointer items-center gap-1 rounded transition-colors hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3", refreshing && "animate-spin")} />
          Refresh
        </button>
        {fetchedAt ? <span>· Last updated {agoLabel(fetchedAt)}</span> : null}
      </div>
    </div>
  );
}
