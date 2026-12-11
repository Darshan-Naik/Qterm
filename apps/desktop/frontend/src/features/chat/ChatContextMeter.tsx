import { cn } from "@/lib/utils";

/** Calm context-window meter. Shows pressure, not contents. */
export function ChatContextMeter({ used, max }: { used?: number; max?: number }) {
  if (!max || max <= 0 || used == null || used < 0) return null;
  const pct = Math.min(100, Math.round((used / max) * 100));
  const tone = pct >= 90 ? "bg-destructive" : pct >= 70 ? "bg-amber-500" : "bg-emerald-500/80";

  return (
    <div
      className="flex min-w-[5.5rem] items-center gap-2 text-[11px] text-muted-foreground"
      title={`${formatCount(used)} / ${formatCount(max)} context`}
    >
      <span className="shrink-0 tabular-nums">{pct}%</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/60">
        <div className={cn("h-full rounded-full transition-[width] duration-300", tone)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function formatCount(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}
