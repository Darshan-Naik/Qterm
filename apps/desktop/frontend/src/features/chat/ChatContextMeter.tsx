import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Compact 16px circular context-window ring filling clockwise, amber >=75%, destructive >=90%. */
export function ChatContextMeter({ used, max }: { used?: number; max?: number }) {
  if (!max || max <= 0 || used == null || used < 0) return null;
  const ratio = Math.min(1, Math.max(0, used / max));
  const pct = Math.round(ratio * 100);
  const r = 6;
  const circ = 2 * Math.PI * r;
  const dash = circ * (1 - ratio);
  const strokeClass =
    pct >= 90
      ? "stroke-destructive"
      : pct >= 75
        ? "stroke-amber-500"
        : "stroke-foreground/70";

  return (
    <WithTooltip label={`${formatCount(used)} / ${formatCount(max)} tokens (${pct}%)`} side="top">
      <div
        className="flex h-7 items-center gap-1.5 rounded-md px-1.5 text-[11px] text-muted-foreground"
        aria-label={`Context usage ${pct}%`}
      >
        <svg width="16" height="16" viewBox="0 0 16 16" className="-rotate-90 shrink-0" aria-hidden>
          <circle
            cx="8"
            cy="8"
            r={r}
            fill="none"
            strokeWidth="2"
            className="stroke-muted-foreground/25"
          />
          <circle
            cx="8"
            cy="8"
            r={r}
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={dash}
            className={cn("transition-[stroke-dashoffset] duration-300", strokeClass)}
          />
        </svg>
        <span className="tabular-nums">{pct}%</span>
      </div>
    </WithTooltip>
  );
}

function formatCount(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}
