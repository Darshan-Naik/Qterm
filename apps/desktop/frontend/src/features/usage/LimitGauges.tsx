import type { UsageLimits } from "./types";

export function LimitGauges({ limits }: { limits: UsageLimits }) {
  if (!limits.windows.length && !limits.note) return null;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-semibold text-foreground/90">Usage limits</span>
        <span className="text-[11px] text-muted-foreground">{limits.source}</span>
      </div>
      {limits.note ? (
        <p className="text-[12px] leading-relaxed text-muted-foreground">{limits.note}</p>
      ) : null}
      {limits.windows.length > 0 ? (
        <div className="space-y-2.5">
          {limits.windows.map((w) => (
            <div key={w.label} className="space-y-1">
              <div className="flex items-baseline justify-between gap-2 text-[12px]">
                <span className="truncate text-foreground/90">{w.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {Math.round(w.usedPercent)}%
                  {w.resetsAt ? ` · resets ${w.resetsAt}` : ""}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full rounded-full bg-foreground/70 transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, w.usedPercent))}%` }}
                />
              </div>
              {w.detail ? (
                <p className="text-[11px] text-muted-foreground">{w.detail}</p>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
