import { useCallback, useMemo, useState } from "react";
import { Table2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  buildChartGeometry,
  CHART_WIDTH,
  chartSeriesColor,
  formatChartValue,
  parseChartSpec,
} from "./chatChart";

/** Interactive multi-series SVG chart card (bar, stacked bar, line, area) with data table toggle. */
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
  const spec = useMemo(() => parseChartSpec(source), [source]);
  const [width, setWidth] = useState(CHART_WIDTH);
  const measure = useCallback((svg: SVGSVGElement | null) => {
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width > 0) setWidth(Math.round(entry.contentRect.width));
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);
  const geometry = useMemo(() => (spec ? buildChartGeometry(spec, width) : null), [spec, width]);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);

  if (!spec || !geometry) {
    return (
      <div className="rounded-lg border border-border/60 bg-card/70 px-3 py-2.5 text-sm">
        <p className="mb-1.5 font-medium text-foreground">{name || "Chart"}</p>
        <pre className="overflow-auto whitespace-pre-wrap break-words font-mono text-meta text-muted-foreground">
          {source}
        </pre>
      </div>
    );
  }

  const title = spec.title || name || "Chart";
  const hoveredCol =
    hoveredIdx !== null && hoveredIdx >= 0 && hoveredIdx < geometry.columns.length
      ? geometry.columns[hoveredIdx]
      : null;

  const tooltipPercentX = hoveredCol ? (hoveredCol.centerX / geometry.width) * 100 : 0;
  const flipLeft = tooltipPercentX > 62;

  return (
    <figure className="overflow-hidden rounded-lg border border-border/60 bg-card/70 text-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-border/40 px-3 py-2">
        <figcaption className="min-w-0 truncate font-medium text-foreground">{title}</figcaption>
        {spec.unit ? (
          <span className="rounded bg-muted/80 px-1.5 py-0.5 text-meta text-muted-foreground">
            {spec.unit}
          </span>
        ) : null}
        <button
          type="button"
          aria-expanded={showTable}
          onClick={() => setShowTable((v) => !v)}
          className={cn(
            "focus-ring ml-auto inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-meta transition-colors",
            showTable
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground hover:bg-hover hover:text-foreground"
          )}
        >
          <Table2 className="size-3" />
          <span>Data</span>
        </button>
      </div>

      {spec.series.length > 1 ? (
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 px-3 pt-2 text-meta text-muted-foreground">
          {spec.series.map((s, idx) => (
            <span key={`${s.name}-${idx}`} className="inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block size-2 rounded-[2px]"
                style={{ backgroundColor: chartSeriesColor(idx) }}
              />
              <span>{s.name}</span>
            </span>
          ))}
        </div>
      ) : null}

      <div
        className="relative px-2 py-2"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        <svg
          ref={measure}
          viewBox={`0 0 ${geometry.width} ${geometry.height}`}
          height={geometry.height}
          className="block w-full select-none text-foreground"
          role="img"
          aria-label={title}
        >
          {/* Horizontal gridlines & Y ticks */}
          {geometry.yTicks.map((tick, idx) => (
            <g key={`y-${idx}`}>
              <line
                x1={geometry.left}
                x2={geometry.width - geometry.right}
                y1={tick.y}
                y2={tick.y}
                stroke="currentColor"
                strokeOpacity={0.1}
                strokeDasharray="2 3"
              />
              <text
                x={geometry.left - 8}
                y={tick.y + 3.5}
                textAnchor="end"
                fontSize={10.5}
                fill="currentColor"
                fillOpacity={0.58}
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {tick.label}
              </text>
            </g>
          ))}

          {/* X-axis labels */}
          {geometry.xLabels.map((lbl) => (
            <text
              key={`x-${lbl.index}`}
              x={lbl.x}
              y={geometry.height - geometry.bottom + 16}
              textAnchor="middle"
              fontSize={10.5}
              fill="currentColor"
              fillOpacity={0.62}
            >
              {lbl.label}
            </text>
          ))}

          {/* Hover column highlight band (bars) or crosshair (line/area) */}
          {hoveredCol ? (
            spec.type === "bar" ? (
              <rect
                x={hoveredCol.hitX}
                y={geometry.top}
                width={hoveredCol.hitWidth}
                height={geometry.height - geometry.bottom - geometry.top}
                fill="currentColor"
                fillOpacity={0.05}
                rx={4}
              />
            ) : (
              <line
                x1={hoveredCol.centerX}
                x2={hoveredCol.centerX}
                y1={geometry.top}
                y2={geometry.height - geometry.bottom}
                stroke="currentColor"
                strokeOpacity={0.28}
                strokeDasharray="3 3"
              />
            )
          ) : null}

          {/* Bars */}
          {geometry.bars.map((bar) => (
            <path
              key={`bar-${bar.seriesIndex}-${bar.pointIndex}`}
              d={bar.path}
              fill={chartSeriesColor(bar.seriesIndex)}
              fillOpacity={
                hoveredIdx === null || hoveredIdx === bar.pointIndex ? 0.88 : 0.45
              }
              className="transition-opacity duration-100"
            />
          ))}

          {/* Area fills + lines + point dots */}
          {geometry.lines.map((ln) => {
            const color = chartSeriesColor(ln.seriesIndex);
            return (
              <g key={`series-${ln.seriesIndex}`}>
                {ln.areaPath ? (
                  <path d={ln.areaPath} fill={color} fillOpacity={0.16} />
                ) : null}
                {ln.linePath ? (
                  <path
                    d={ln.linePath}
                    fill="none"
                    stroke={color}
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ) : null}
                {ln.dots.map((dot) => (
                  <circle
                    key={`dot-${ln.seriesIndex}-${dot.pointIndex}`}
                    cx={dot.cx}
                    cy={dot.cy}
                    r={hoveredIdx === dot.pointIndex ? 4.5 : 3}
                    fill={color}
                    stroke="var(--card)"
                    strokeWidth={1.5}
                  />
                ))}
              </g>
            );
          })}

          {/* Hovered line/area focus dots (even when there are many points) */}
          {hoveredCol && spec.type !== "bar"
            ? hoveredCol.values.map((v) =>
                v.y !== null ? (
                  <circle
                    key={`focus-${v.seriesIndex}`}
                    cx={hoveredCol.centerX}
                    cy={v.y}
                    r={4.5}
                    fill={chartSeriesColor(v.seriesIndex)}
                    stroke="var(--card)"
                    strokeWidth={2}
                  />
                ) : null
              )
            : null}

          {/* Baseline axis */}
          <line
            x1={geometry.left}
            x2={geometry.width - geometry.right}
            y1={geometry.baseY}
            y2={geometry.baseY}
            stroke="currentColor"
            strokeOpacity={0.22}
          />

          {/* Interactive hit zones */}
          {geometry.columns.map((col) => (
            <rect
              key={`hit-${col.index}`}
              x={col.hitX}
              y={geometry.top}
              width={col.hitWidth}
              height={geometry.height - geometry.bottom - geometry.top}
              fill="transparent"
              className="cursor-crosshair"
              onMouseEnter={() => setHoveredIdx(col.index)}
              onMouseMove={() => {
                if (hoveredIdx !== col.index) setHoveredIdx(col.index);
              }}
            />
          ))}
        </svg>

        {/* Interactive tooltip */}
        {hoveredCol ? (
          <div
            className="pointer-events-none absolute top-3 z-20 min-w-28 rounded-md border border-border bg-popover/95 px-2.5 py-1.5 text-meta text-popover-foreground shadow-md backdrop-blur-xs"
            style={
              flipLeft
                ? { right: `${Math.max(3, 100 - tooltipPercentX + 2)}%` }
                : { left: `${Math.min(82, tooltipPercentX + 2)}%` }
            }
          >
            <div className="mb-1 font-medium text-foreground">{hoveredCol.label}</div>
            <div className="space-y-0.5">
              {hoveredCol.values.map((v) => (
                <div key={v.seriesIndex} className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span
                      className="inline-block size-2 shrink-0 rounded-[2px]"
                      style={{ backgroundColor: chartSeriesColor(v.seriesIndex) }}
                    />
                    <span className="max-w-28 truncate">
                      {spec.series.length > 1 ? v.name : title}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-foreground">
                    {formatChartValue(v.value, spec.unit)}
                  </span>
                </div>
              ))}
              {spec.stacked && hoveredCol.total !== null ? (
                <div className="mt-1 flex items-center justify-between gap-3 border-t border-border/60 pt-1 font-medium">
                  <span className="text-muted-foreground">Total</span>
                  <span className="font-mono tabular-nums text-foreground">
                    {formatChartValue(hoveredCol.total, spec.unit)}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {showTable ? (
        <div className="max-h-56 overflow-auto border-t border-border/50 bg-muted/20">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 border-b border-border/50 bg-muted/60 backdrop-blur-xs">
              <tr>
                <th className="px-3 py-1.5 text-left font-medium text-muted-foreground">Label</th>
                {spec.series.map((s, idx) => (
                  <th
                    key={`th-${idx}`}
                    className="px-3 py-1.5 text-right font-medium text-muted-foreground"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {spec.series.length > 1 ? (
                        <span
                          className="inline-block size-2 rounded-[2px]"
                          style={{ backgroundColor: chartSeriesColor(idx) }}
                        />
                      ) : null}
                      <span>{s.name}</span>
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40">
              {spec.x.map((label, rowIdx) => (
                <tr key={`row-${rowIdx}`} className="hover:bg-hover">
                  <td className="px-3 py-1 text-foreground">{label}</td>
                  {spec.series.map((s, colIdx) => (
                    <td
                      key={`cell-${rowIdx}-${colIdx}`}
                      className="px-3 py-1 text-right font-mono tabular-nums text-foreground/90"
                    >
                      {formatChartValue(s.data[rowIdx], spec.unit)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </figure>
  );
}
