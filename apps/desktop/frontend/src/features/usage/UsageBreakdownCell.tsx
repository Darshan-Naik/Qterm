import { exactTokens, formatCompact } from "./format";

/** One kind of token, and how many of it went by. */
export function UsageBreakdownCell({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="text-micro uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-sm font-medium tabular-nums" title={exactTokens(value)}>
        {formatCompact(value)}
      </div>
    </div>
  );
}
