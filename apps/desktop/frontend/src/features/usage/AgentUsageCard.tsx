import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { formatTime } from "@/lib/formatTime";
import { DailyChart } from "./DailyChart";
import { LimitGauges } from "./LimitGauges";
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
  const updated = report.fetchedAt || fetchedAt;
  const totalTokens = totals?.totalTokens || 0;
  const sessions = totals?.sessions || 0;
  const inputTokens = totals?.inputTokens || 0;
  const outputTokens = totals?.outputTokens || 0;
  const cacheRead = totals?.cacheReadTokens || 0;
  const cacheWrite = totals?.cacheCreationTokens || 0;

  return (
    <section className="rounded-lg border border-border/60 bg-background/40">
      <header className="flex items-center justify-between gap-4 border-b border-border/50 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <AgentIcon agent={report.adapterId} className="size-5 shrink-0" />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold">{report.name || report.adapterId}</span>
            <span className="truncate text-[11px] text-muted-foreground">
              {sessions} session{sessions === 1 ? "" : "s"} · last active {fullDate(report.lastAt)}
              {updated ? ` · updated ${formatTime(updated)}` : ""}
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
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              tokens
            </span>
          </div>
          <div className="flex flex-col items-end border-l border-border/50 pl-4">
            <span className="text-lg font-semibold leading-tight tabular-nums">
              {formatUsd(totals?.costUsd)}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              est. spent
            </span>
          </div>
        </div>
      </header>

      <div className="space-y-4 px-4 py-3">
        {totalTokens > 0 ? (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <BreakdownCell label="Input" value={inputTokens} />
            <BreakdownCell label="Output" value={outputTokens} />
            <BreakdownCell label="Cache read" value={cacheRead} />
            <BreakdownCell label="Cache write" value={cacheWrite} />
          </div>
        ) : null}

        {limits ? (
          <LimitGauges
            limits={limits}
            fetchedAt={updated || null}
            refreshing={refreshing}
            onRefresh={onRefresh}
          />
        ) : null}

        {daily.length > 0 ? (
          <div className="space-y-1.5">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
              Last {daily.length} day{daily.length === 1 ? "" : "s"}
            </span>
            <DailyChart daily={daily} />
          </div>
        ) : null}

        {byModel.length > 0 ? (
          <div className="overflow-hidden rounded-md border border-border/50">
            <table className="w-full text-xs">
              <thead className="bg-sidebar/40 text-muted-foreground">
                <tr>
                  <th className="px-3 py-1.5 text-left font-medium">Model</th>
                  <th className="px-3 py-1.5 text-right font-medium">Tokens</th>
                  <th className="px-3 py-1.5 text-right font-medium">Est. spent</th>
                </tr>
              </thead>
              <tbody>
                {byModel.map((m) => (
                  <tr key={m.model} className="border-t border-border/40">
                    <td className="max-w-[260px] truncate px-3 py-1.5" title={m.model}>
                      {m.model}
                    </td>
                    <td
                      className="px-3 py-1.5 text-right tabular-nums"
                      title={exactTokens(m.totalTokens)}
                    >
                      {formatCompact(m.totalTokens)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                      {formatUsd(m.costUsd)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function BreakdownCell({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border/40 bg-secondary/20 px-2.5 py-1.5">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-[13px] font-medium tabular-nums" title={exactTokens(value)}>
        {formatCompact(value)}
      </div>
    </div>
  );
}
