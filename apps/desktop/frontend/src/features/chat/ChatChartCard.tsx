import { useMemo } from "react";

type ChartPoint = { label: string; value: number };

/** Minimal bar chart from JSON `[{label,value}]` or `labels`/`values` objects. */
export function ChatChartCard({
  name,
  code,
  text,
}: {
  name?: string;
  code?: string;
  text?: string;
}) {
  const source = code || text || "";
  const points = useMemo(() => parsePoints(source), [source]);
  const max = Math.max(1, ...points.map((p) => Math.abs(p.value)));

  return (
    <div className="rounded-lg border border-border/60 bg-card/70 px-3 py-2.5 text-[12.5px]">
      <p className="mb-2 font-medium text-foreground">{name || "Chart"}</p>
      {points.length === 0 ? (
        <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-[11px] text-muted-foreground">
          {source}
        </pre>
      ) : (
        <ul className="space-y-1.5">
          {points.map((p, idx) => (
            <li key={`${p.label}-${idx}`} className="flex items-center gap-2">
              <span className="w-24 shrink-0 truncate text-[11px] text-muted-foreground" title={p.label}>
                {p.label}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/60">
                <div
                  className={p.value < 0 ? "h-full rounded-full bg-destructive/70" : "h-full rounded-full bg-primary/75"}
                  style={{ width: `${Math.max(4, (Math.abs(p.value) / max) * 100)}%` }}
                />
              </div>
              <span className="min-w-10 shrink-0 text-right tabular-nums text-[11px] text-muted-foreground">
                {p.value}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function parsePoints(raw: string): ChartPoint[] {
  try {
    const data = JSON.parse(raw) as unknown;
    if (Array.isArray(data)) {
      return data
        .map((row) => {
          if (!row || typeof row !== "object") return null;
          const r = row as Record<string, unknown>;
          const label = String(r.label ?? r.name ?? r.x ?? "");
          const value = Number(r.value ?? r.y ?? r.count ?? NaN);
          if (!label || !Number.isFinite(value)) return null;
          return { label, value };
        })
        .filter(Boolean) as ChartPoint[];
    }
    if (data && typeof data === "object") {
      const obj = data as { labels?: unknown[]; values?: unknown[]; data?: unknown[] };
      if (Array.isArray(obj.labels) && Array.isArray(obj.values)) {
        return obj.labels.map((label, i) => ({
          label: String(label),
          value: Number(obj.values?.[i] ?? 0),
        }));
      }
    }
  } catch {
    /* ignore */
  }
  return [];
}
