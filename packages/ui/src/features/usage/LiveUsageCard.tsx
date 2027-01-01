import { RefreshCw } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import { formatCompact, formatUsd } from "./format";
import type { AgentUsageReport } from "./types";
import { OtherAccounts } from "./OtherAccounts";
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
    <section className="space-y-2 rounded-md border border-border/60 bg-card/40 p-2.5">
      <header className="flex items-center gap-2">
        <AgentIcon agent={report.adapterId} className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate text-sm font-medium">{report.name || report.adapterId}</span>
        {limits?.note ? (
          <span className="min-w-0 truncate text-meta text-muted-foreground">{limits.note}</span>
        ) : null}
        <IconButton
          label={`Refresh ${report.name || report.adapterId}`}
          className="ml-auto"
          disabled={syncing}
          onClick={onRefresh}
        >
          <RefreshCw className={cn(syncing && "animate-spin")} />
        </IconButton>
      </header>
      {windows.length > 0 ? (
        windows.map((w) => <UsageWindowRow key={w.label} window={w} />)
      ) : (
        <div className="flex justify-between text-xs tabular-nums text-muted-foreground">
          <span>{formatCompact(totals.totalTokens)} tokens</span>
          {totals.costUsd !== null ? <span>{formatUsd(totals.costUsd)} est.</span> : null}
        </div>
      )}
      <OtherAccounts report={report} />
    </section>
  );
}
