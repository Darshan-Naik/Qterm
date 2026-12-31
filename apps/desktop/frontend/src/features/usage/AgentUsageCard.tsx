import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { formatTime } from "@/lib/formatTime";
import { DailyChart } from "./DailyChart";
import { LimitGauges } from "./LimitGauges";
import { ModelUsageTable } from "./ModelUsageTable";
import { UsageBreakdownCell } from "./UsageBreakdownCell";
import { exactTokens, formatCompact, formatUsd, fullDate } from "./format";
import type { AgentUsageReport } from "./types";

type AgentUsageCardProps = {
  report: AgentUsageReport;
  fetchedAt: number | null;
  refreshing: boolean;
  onRefresh: () => void;
};

/**
 * One agent's usage: identity + headline (tokens, est. spent), token breakdown,
 * live limit gauges, 30-day history chart, and per-model breakdown table.
 */
export function AgentUsageCard({
  report,
  fetchedAt,
  refreshing,
  onRefresh,
}: AgentUsageCardProps) {
  const { totals, byModel, daily, limits } = report;
  const totalTokens = totals?.totalTokens || 0;
  const sessions = totals?.sessions || 0;
  const inputTokens = totals?.inputTokens || 0;
  const outputTokens = totals?.outputTokens || 0;
  const cacheRead = totals?.cacheReadTokens || 0;
  const cacheWrite = totals?.cacheCreationTokens || 0;

  return (
    <section className="rounded-lg border border-border/60 bg-card/40">
      <header className="flex items-center justify-between gap-4 border-b border-border/60 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AgentIcon agent={report.adapterId} className="size-5 shrink-0" />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{report.name || report.adapterId}</span>
            <span className="truncate text-meta text-muted-foreground">
              {sessions} session{sessions === 1 ? "" : "s"} · last active {fullDate(report.lastAt)}
              {fetchedAt ? ` · updated ${formatTime(fetchedAt)}` : ""}
            </span>
          </div>
        </div>
        <div className="flex shrink-0 items-stretch gap-4">
          <div className="flex flex-col items-end">
            <span
              className="text-lg font-semibold leading-tight tabular-nums"
              title={exactTokens(totalTokens)}
            >
              {formatCompact(totalTokens)}
            </span>
            <span className="text-micro uppercase tracking-wider text-muted-foreground">
              tokens
            </span>
          </div>
          <div className="flex flex-col items-end border-l border-border/60 pl-4">
            <span className="text-lg font-semibold leading-tight tabular-nums">
              {formatUsd(totals?.costUsd)}
            </span>
            <span className="text-micro uppercase tracking-wider text-muted-foreground">
              est. spent
            </span>
          </div>
        </div>
      </header>

      <div className="divide-y divide-border/50 px-4 [&>*]:py-3">
        {totalTokens > 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <UsageBreakdownCell label="Input" value={inputTokens} />
            <UsageBreakdownCell label="Output" value={outputTokens} />
            <UsageBreakdownCell label="Cache read" value={cacheRead} />
            <UsageBreakdownCell label="Cache write" value={cacheWrite} />
          </div>
        ) : null}

        {limits ? <LimitGauges limits={limits} refreshing={refreshing} onRefresh={onRefresh} /> : null}

        {daily.length > 0 ? (
          <div className="space-y-2">
            <span className="block text-micro font-medium uppercase tracking-wider text-muted-foreground">
              Last {daily.length} day{daily.length === 1 ? "" : "s"}
            </span>
            <DailyChart daily={daily} />
          </div>
        ) : null}

        {byModel.length > 0 ? (
          <div>
            <ModelUsageTable models={byModel} />
          </div>
        ) : null}
      </div>
    </section>
  );
}
