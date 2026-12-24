import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { agoLabel } from "./format";
import type { UsageLimits } from "./types";
import { UsageWindowRow } from "./UsageWindowRow";

type LimitGaugesProps = {
  limits: UsageLimits;
  fetchedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
};

/** A plan's limit windows, and when they were read. */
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
      {limits.windows.map((w) => (
        <UsageWindowRow key={w.label} window={w} roomy />
      ))}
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
        {fetchedAt ? <span>· Updated {agoLabel(fetchedAt)}</span> : null}
      </div>
    </div>
  );
}
