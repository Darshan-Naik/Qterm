import { useState } from "react";
import { cn } from "@/lib/utils";
import { exactTokens, formatCompact, shortDate } from "./format";
import type { UsageDayStat } from "./types";

/**
 * Day-by-day bar chart (up to 30 days). Heights normalize to the busiest day
 * so quiet days still show a sliver, with hover tooltip and spaced date ticks.
 */
export function DailyChart({ daily }: { daily: UsageDayStat[] }) {
  const [hover, setHover] = useState<number | null>(null);
  if (daily.length === 0) return null;

  const max = Math.max(...daily.map((d) => d.totalTokens), 1);
  const n = daily.length;
  const ticks = [...new Set([0, Math.floor(n / 3), Math.floor((2 * n) / 3), n - 1])];
  const active = hover === null ? null : daily[hover];

  return (
    <div className="space-y-1">
      <div className="relative">
        {active ? (
          <div
            className="pointer-events-none absolute -top-1 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-[11px] shadow-md"
            style={{
              left: `${Math.min(92, Math.max(8, ((hover! + 0.5) / n) * 100))}%`,
            }}
          >
            <span className="font-medium">{shortDate(active.date)}</span>
            <span className="ml-1.5 tabular-nums text-muted-foreground">
              {formatCompact(active.totalTokens)} tokens
            </span>
          </div>
        ) : null}
        <div className="flex h-16 items-end gap-[3px]">
          {daily.map((d, i) => {
            const pct = Math.max(4, Math.round((d.totalTokens / max) * 100));
            const isHover = hover === i;
            return (
              <div
                key={d.date}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover((h) => (h === i ? null : h))}
                className={cn(
                  "flex-1 rounded-sm transition-colors",
                  isHover ? "bg-primary" : "bg-primary/40 hover:bg-primary/70"
                )}
                style={{ height: `${pct}%` }}
                title={`${shortDate(d.date)} · ${exactTokens(d.totalTokens)}`}
              />
            );
          })}
        </div>
      </div>
      <div className="flex justify-between text-[10px] tabular-nums text-muted-foreground">
        {ticks.map((i) => (
          <span key={i}>{shortDate(daily[i].date)}</span>
        ))}
      </div>
    </div>
  );
}
