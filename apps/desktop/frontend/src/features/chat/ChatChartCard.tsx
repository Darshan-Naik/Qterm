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
  const max = Math.max(1, ...points.map((p) => p.value));

  return (
    <div className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5 text-[12.5px]">
      <p className="mb-2 font-medium text-foreground">{name || "Chart"}</p>
      {points.length === 0 ? (
        <pre className="overflow-auto whitespace-pre-wrap font-mono text-[11px] text-muted-foreground">
          {source}
        </pre>
      ) : (
        <ul className="space-y-1.5">
          {points.map((p) => (
            <li key={p.label} className="flex items-center gap-2">
              <span className="w-20 shrink-0 truncate text-[11px] text-muted-foreground">{p.label}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted/50">
                <div
                  className="h-full rounded-full bg-foreground/50"
                  style={{ width: `${Math.max(4, (p.value / max) * 100)}%` }}
                />
              </div>
              <span className="w-10 shrink-0 text-right tabular-nums text-[11px] text-muted-foreground">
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
