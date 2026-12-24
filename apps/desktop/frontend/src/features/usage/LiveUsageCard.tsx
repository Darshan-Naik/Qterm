import { RefreshCw } from "lucide-react";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import { formatCompact, formatUsd } from "./format";
import type { AgentUsageReport } from "./types";
import { UsageWindowRow } from "./UsageWindowRow";

type LiveUsageCardProps = {
  report: AgentUsageReport;
  syncing: boolean;
  onRefresh: () => void;
};

/** One agent in the title bar's usage list: its limits, or the tokens it used. */
export function LiveUsageCard({ report, syncing, onRefresh }: LiveUsageCardProps) {
  const { limits, totals } = report;
  const windows = limits?.windows ?? [];
  return (
    <section className="space-y-2 rounded-md border border-border/50 bg-background/40 p-2.5">
      <header className="flex items-center gap-2">
        <AgentIcon agent={report.adapterId} className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate text-[12.5px] font-medium">{report.name || report.adapterId}</span>
        {limits?.note ? (
          <span className="min-w-0 truncate text-[11px] text-muted-foreground">{limits.note}</span>
        ) : null}
        <button
          type="button"
          onClick={onRefresh}
          disabled={syncing}
          aria-label={`Refresh ${report.name} usage`}
          className="ml-auto inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-default disabled:opacity-50"
        >
          <RefreshCw className={cn("size-3", syncing && "animate-spin")} />
        </button>
      </header>
      {windows.length > 0 ? (
        windows.map((w) => <UsageWindowRow key={w.label} window={w} />)
      ) : (
        <div className="flex justify-between text-[11.5px] tabular-nums text-muted-foreground">
          <span>{formatCompact(totals.totalTokens)} tokens</span>
          {totals.costUsd !== null ? <span>{formatUsd(totals.costUsd)} est.</span> : null}
        </div>
      )}
    </section>
  );
}
