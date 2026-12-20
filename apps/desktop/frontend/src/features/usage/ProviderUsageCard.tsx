import { RefreshCw } from "lucide-react";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import { formatCompact, formatUsd } from "./format";
import { hasLimits, usageBarTone, usageTextTone } from "./liveUsageStore";
import type { AgentUsageReport } from "./types";

type ProviderUsageCardProps = {
  report: AgentUsageReport;
  syncing: boolean;
  onRefresh: () => void;
};

/** One provider in the live usage popover: its limit bars, or tokens when it has none. */
export function ProviderUsageCard({ report, syncing, onRefresh }: ProviderUsageCardProps) {
  const limits = hasLimits(report) ? report.limits : null;
  const name = report.name || report.adapterId;

  return (
    <div className="space-y-2 rounded-md border border-border/50 bg-background/50 p-2.5">
      <div className="flex items-center gap-2">
        <AgentIcon agent={report.adapterId} className="size-3.5 shrink-0 opacity-100" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-medium text-foreground">{name}</div>
          {limits?.note ? (
            <div className="truncate text-[10.5px] text-muted-foreground">{limits.note}</div>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={syncing}
          aria-label={`Refresh ${name} usage`}
          title={`Refresh ${name}`}
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3", syncing && "animate-spin")} />
        </button>
      </div>

      {limits ? (
        <div className="space-y-2">
          {limits.windows.map((w) => {
            const pct = Math.round(w.usedPercent);
            const meta = [w.detail, w.resetsAt ? `Resets ${w.resetsAt}` : null].filter(Boolean).join(" · ");
            return (
              <div key={w.label} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="min-w-0 truncate text-foreground/90">{w.label}</span>
                  <span className={cn("shrink-0 font-medium tabular-nums", usageTextTone(pct))}>
                    {pct}% used
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-border/50">
                  <div
                    className={cn("h-full rounded-full transition-[width] duration-300", usageBarTone(pct))}
                    style={{ width: `${Math.max(2, Math.min(100, pct))}%` }}
                  />
                </div>
                {meta ? <div className="truncate text-[10.5px] text-muted-foreground">{meta}</div> : null}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="tabular-nums">{formatCompact(report.totals?.totalTokens || 0)} tokens</span>
          {report.totals?.costUsd != null ? (
            <span className="tabular-nums">{formatUsd(report.totals.costUsd)} est.</span>
          ) : null}
        </div>
      )}
    </div>
  );
}
