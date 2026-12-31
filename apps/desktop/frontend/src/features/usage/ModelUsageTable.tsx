import { exactTokens, formatCompact, formatUsd } from "./format";
import { shareOf } from "./headline";
import type { UsageModelStat } from "./types";

/** Which models the tokens went to: each one's share, tokens and estimated spend. */
export function ModelUsageTable({ models }: { models: readonly UsageModelStat[] }) {
  const total = models.reduce((sum, m) => sum + m.totalTokens, 0);
  return (
    <div className="overflow-hidden rounded-md border border-border/60">
      <table className="w-full text-xs">
        <thead className="bg-sidebar/40 text-muted-foreground">
          <tr>
            <th className="px-3 py-1.5 text-left font-medium">Model</th>
            <th className="w-28 px-3 py-1.5 text-left font-medium">Share</th>
            <th className="px-3 py-1.5 text-right font-medium">Tokens</th>
            <th className="px-3 py-1.5 text-right font-medium">Est. spent</th>
          </tr>
        </thead>
        <tbody>
          {models.map((m) => {
            const share = shareOf(m.totalTokens, total);
            return (
              <tr key={m.model} className="border-t border-border/40">
                <td className="max-w-[220px] truncate px-3 py-1.5" title={m.model}>
                  {m.model}
                </td>
                <td className="px-3 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-border/50">
                      <span
                        className="block h-full rounded-full bg-primary/70"
                        style={{ width: `${share > 0 ? Math.max(4, share) : 0}%` }}
                      />
                    </span>
                    <span className="w-8 text-right text-meta tabular-nums text-muted-foreground">{share}%</span>
                  </div>
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums" title={exactTokens(m.totalTokens)}>
                  {formatCompact(m.totalTokens)}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">{formatUsd(m.costUsd)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
