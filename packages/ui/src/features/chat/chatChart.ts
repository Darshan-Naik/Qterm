/**
 * Pure parsing and SVG geometry for chat charts.
 *
 * Accepts both the multi-series JSON schema:
 *   { "type": "bar" | "line" | "area", "title"?: "...", "unit"?: "ms",
 *     "x": ["Mon", "Tue"], "stacked"?: false,
 *     "series": [{ "name": "p50", "data": [120, 135] }] }
 * and legacy `[{ label, value }]` or `{ labels, values }` shapes.
 */

export type ChartType = "bar" | "line" | "area";

export type ChartSeries = {
  name: string;
  data: (number | null)[];
};

export type ChartSpec = {
  type: ChartType;
  title: string;
  unit: string;
  x: string[];
  stacked: boolean;
  series: ChartSeries[];
};

export type ChartTick = {
  value: number;
  label: string;
  y: number;
};

export type ChartXLabel = {
  index: number;
  label: string;
  x: number;
};

export type ChartBarRect = {
  seriesIndex: number;
  pointIndex: number;
  path: string;
  value: number;
};

export type ChartLineShape = {
  seriesIndex: number;
  linePath: string;
  areaPath?: string;
  dots: Array<{ pointIndex: number; cx: number; cy: number; value: number }>;
};

export type ChartColumn = {
  index: number;
  label: string;
  centerX: number;
  hitX: number;
  hitWidth: number;
  values: Array<{
    seriesIndex: number;
    name: string;
    value: number | null;
    y: number | null;
  }>;
  total: number | null;
};

export type ChartGeometry = {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  baseY: number;
  domain: [number, number];
  yTicks: ChartTick[];
  xLabels: ChartXLabel[];
  bars: ChartBarRect[];
  lines: ChartLineShape[];
  columns: ChartColumn[];
};

/** Colorblind-safe series palette with strong contrast on light and dark surfaces. */
export const CHART_PALETTE = [
  "var(--chat-chart-1, #3b82f6)",
  "var(--chat-chart-2, #f59e0b)",
  "var(--chat-chart-3, #14b8a6)",
  "var(--chat-chart-4, #ec4899)",
  "var(--chat-chart-5, #8b5cf6)",
  "var(--chat-chart-6, #22c55e)",
  "var(--chat-chart-7, #ef4444)",
  "var(--chat-chart-8, #06b6d4)",
] as const;

export const MAX_CHART_SERIES = 8;
export const MAX_CHART_POINTS = 500;

/** Drawn at until its box has been measured. */
export const CHART_WIDTH = 640;
const MIN_WIDTH = 240;
const HEIGHT = 250;
const TOP = 14;
const BOTTOM = 28;
const RIGHT = 16;
const CHAR_PX = 6.4;
const BAR_MAX = 28;
const BAR_GAP = 2;
const LABEL_MAX = 16;
const DOTS_UP_TO = 14;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function cleanZero(n: number): number {
  return Object.is(n, -0) || Math.abs(n) < 1e-12 ? 0 : Number(n.toPrecision(12));
}

export function chartSeriesColor(index: number): string {
  return CHART_PALETTE[index % CHART_PALETTE.length];
}

export function formatChartValue(value: number | null, unit = ""): string {
  if (value === null || !Number.isFinite(value)) return "–";
  const formatted = new Intl.NumberFormat("en", { maximumFractionDigits: 2 }).format(value);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function formatAxisTick(value: number, compact: boolean): string {
  return new Intl.NumberFormat("en", {
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: 2,
  }).format(value);
}

/** Parse standard multi-series JSON or legacy single-series formats into a normalized spec. */
export function parseChartSpec(raw: string): ChartSpec | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }

  // Legacy array format: [{ label, value }, ...]
  if (Array.isArray(parsed)) {
    const x: string[] = [];
    const data: number[] = [];
    for (const row of parsed) {
      if (!isRecord(row)) continue;
      const label = String(row.label ?? row.name ?? row.x ?? "").trim();
      const value = Number(row.value ?? row.y ?? row.count ?? NaN);
      if (!label || !Number.isFinite(value)) continue;
      x.push(label);
      data.push(value);
    }
    if (x.length === 0 || x.length > MAX_CHART_POINTS) return null;
    return {
      type: "bar",
      title: "",
      unit: "",
      x,
      stacked: false,
      series: [{ name: "Value", data }],
    };
  }

  if (!isRecord(parsed)) return null;

  const title = typeof parsed.title === "string" ? parsed.title.trim() : "";
  const unit = typeof parsed.unit === "string" ? parsed.unit.trim() : "";

  // Standard multi-series schema
  if (Array.isArray(parsed.x) && Array.isArray(parsed.series)) {
    const type: ChartType | null =
      parsed.type === "line" || parsed.type === "area" || parsed.type === "bar"
        ? parsed.type
        : parsed.type === undefined
          ? "bar"
          : null;
    if (!type) return null;

    const x = parsed.x.map((label) => String(label));
    if (x.length === 0 || x.length > MAX_CHART_POINTS) return null;
    if (parsed.series.length === 0 || parsed.series.length > MAX_CHART_SERIES) return null;

    const series: ChartSeries[] = [];
    for (let i = 0; i < parsed.series.length; i++) {
      const entry = parsed.series[i];
      if (!isRecord(entry) || !Array.isArray(entry.data) || entry.data.length !== x.length) {
        return null;
      }
      const data: (number | null)[] = [];
      for (const value of entry.data) {
        if (value === null) {
          data.push(null);
        } else if (typeof value === "number" && Number.isFinite(value)) {
          data.push(value);
        } else {
          return null;
        }
      }
      series.push({
        name:
          typeof entry.name === "string" && entry.name.trim()
            ? entry.name.trim()
            : title || `Series ${i + 1}`,
        data,
      });
    }

    const nonNull = series.flatMap((s) => s.data).filter((v): v is number => v !== null);
    if (nonNull.length === 0) return null;

    return {
      type,
      title,
      unit,
      x,
      stacked:
        parsed.stacked === true &&
        type === "bar" &&
        series.length > 1 &&
        nonNull.every((v) => v >= 0),
      series,
    };
  }

  // Legacy object format: { labels: [...], values: [...] }
  if (Array.isArray(parsed.labels) && Array.isArray(parsed.values)) {
    const len = Math.min(parsed.labels.length, parsed.values.length);
    if (len === 0 || len > MAX_CHART_POINTS) return null;
    const x: string[] = [];
    const data: (number | null)[] = [];
    let hasFinite = false;
    for (let i = 0; i < len; i++) {
      const label = String(parsed.labels[i]);
      const rawVal = parsed.values[i];
      if (rawVal === null) {
        x.push(label);
        data.push(null);
      } else {
        const num = Number(rawVal);
        if (!Number.isFinite(num)) return null;
        x.push(label);
        data.push(num);
        hasFinite = true;
      }
    }
    if (!hasFinite) return null;
    const type: ChartType =
      parsed.type === "line" || parsed.type === "area" ? parsed.type : "bar";
    return {
      type,
      title,
      unit,
      x,
      stacked: false,
      series: [{ name: title || "Value", data }],
    };
  }

  return null;
}

/** Computes rounded 1-2-5 nice axis ticks and nice domain bounds. */
export function computeNiceTicks(
  low: number,
  high: number,
  targetCount = 5
): { ticks: number[]; domain: [number, number] } {
  if (!Number.isFinite(low) || !Number.isFinite(high)) {
    return { ticks: [0, 0.5, 1], domain: [0, 1] };
  }
  let lo = Math.min(low, high);
  let hi = Math.max(low, high);
  if (lo === hi) {
    hi = lo + 1;
  }

  const range = hi - lo;
  const roughStep = range / Math.max(1, targetCount - 1);
  const exponent = Math.floor(Math.log10(roughStep));
  const magnitude = 10 ** exponent;
  const fraction = roughStep / magnitude;
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  const step = niceFraction * magnitude;

  const niceLow = cleanZero(Math.floor(lo / step) * step);
  const niceHigh = cleanZero(Math.ceil(hi / step) * step);

  const ticks: number[] = [];
  const steps = Math.min(12, Math.max(1, Math.round((niceHigh - niceLow) / step)));
  for (let i = 0; i <= steps; i++) {
    ticks.push(cleanZero(niceLow + i * step));
  }
  return { ticks, domain: [niceLow, ticks[ticks.length - 1] ?? niceHigh] };
}

/** SVG path for a bar: flat on the baseline, optionally rounded at the free end. */
export function barPath(
  x: number,
  base: number,
  end: number,
  width: number,
  rounded: boolean
): string {
  const r = rounded ? Math.min(4, width / 2, Math.abs(end - base)) : 0;
  const toward = end < base ? 1 : -1;
  if (r <= 0.1) {
    return (
      `M${round1(x)},${round1(base)}` +
      `V${round1(end)}` +
      `H${round1(x + width)}` +
      `V${round1(base)}Z`
    );
  }
  return (
    `M${round1(x)},${round1(base)}` +
    `V${round1(end + toward * r)}` +
    `Q${round1(x)},${round1(end)} ${round1(x + r)},${round1(end)}` +
    `H${round1(x + width - r)}` +
    `Q${round1(x + width)},${round1(end)} ${round1(x + width)},${round1(end + toward * r)}` +
    `V${round1(base)}Z`
  );
}

/** SVG polyline path supporting null gaps as separate segments. */
export function linePath(points: ReadonlyArray<{ x: number; y: number } | null>): string {
  const segments: string[] = [];
  let inSegment = false;
  for (const pt of points) {
    if (!pt) {
      inSegment = false;
      continue;
    }
    const cmd = inSegment ? "L" : "M";
    segments.push(`${cmd}${round1(pt.x)},${round1(pt.y)}`);
    inSegment = true;
  }
  return segments.join("");
}

/** SVG filled area path supporting null gaps, closed down to baseY. */
export function areaPath(
  points: ReadonlyArray<{ x: number; y: number } | null>,
  baseY: number
): string {
  const shapes: string[] = [];
  let run: Array<{ x: number; y: number }> = [];

  const flush = () => {
    if (run.length < 2) {
      run = [];
      return;
    }
    const first = run[0];
    const last = run[run.length - 1];
    const top = run.map((pt, idx) => `${idx === 0 ? "M" : "L"}${round1(pt.x)},${round1(pt.y)}`).join("");
    shapes.push(`${top}L${round1(last.x)},${round1(baseY)}L${round1(first.x)},${round1(baseY)}Z`);
    run = [];
  };

  for (const pt of points) {
    if (!pt) {
      flush();
    } else {
      run.push(pt);
    }
  }
  flush();
  return shapes.join("");
}

/**
 * Computes complete SVG geometry for rendering and hover hit-testing, at the
 * width it is shown: scaling a drawing up would scale its text with it.
 */
export function buildChartGeometry(spec: ChartSpec, shownWidth = CHART_WIDTH): ChartGeometry {
  const chartWidth = Math.max(MIN_WIDTH, Math.round(shownWidth));
  const { type, x, series, stacked } = spec;
  const count = x.length;

  const tops = stacked
    ? x.map((_, i) => series.reduce((sum, s) => sum + (s.data[i] ?? 0), 0))
    : series.flatMap((s) => s.data).filter((v): v is number => v !== null);

  let low = Math.min(...tops);
  let high = Math.max(...tops);
  // Bars and areas encode magnitude from zero; lines zoom in when values sit far above zero.
  if (type !== "line" || (low >= 0 && low <= high / 2)) low = Math.min(0, low);
  if (type !== "line") high = Math.max(0, high);
  if (low === high) high = low + 1;

  const { ticks, domain } = computeNiceTicks(low, high, 6);
  const [domainLow, domainHigh] = domain;
  const compact = Math.max(Math.abs(domainLow), Math.abs(domainHigh)) >= 10_000;

  const tickLabels = ticks.map((t) => formatAxisTick(t, compact));
  const maxTickChars = Math.max(1, ...tickLabels.map((l) => l.length));
  const left = Math.max(36, Math.ceil(maxTickChars * CHAR_PX) + 14);
  const plotWidth = chartWidth - left - RIGHT;
  const plotHeight = HEIGHT - BOTTOM - TOP;

  const yOf = (value: number): number =>
    TOP + ((domainHigh - value) / (domainHigh - domainLow)) * plotHeight;

  const baseValue = Math.min(Math.max(0, domainLow), domainHigh);
  const baseY = yOf(baseValue);

  const step = plotWidth / count;
  const bandwidth = step * 0.7;
  const centerX = (i: number): number => left + (i + 0.5) * step;

  const yTicks: ChartTick[] = ticks.map((value, i) => ({
    value,
    label: tickLabels[i],
    y: round1(yOf(value)),
  }));

  const truncated = x.map((label) =>
    label.length > LABEL_MAX ? `${label.slice(0, LABEL_MAX - 1)}…` : label
  );
  const widestLabel = Math.max(1, ...truncated.map((l) => l.length)) * CHAR_PX + 14;
  const every = Math.max(1, Math.ceil(count / Math.max(1, Math.floor(plotWidth / widestLabel))));
  const xLabels: ChartXLabel[] = [];
  for (let i = 0; i < count; i++) {
    if (i % every !== 0) continue;
    xLabels.push({ index: i, label: truncated[i], x: round1(centerX(i)) });
  }

  const bars: ChartBarRect[] = [];
  const lines: ChartLineShape[] = [];

  if (type === "bar" && stacked) {
    const barW = Math.max(2, Math.min(BAR_MAX, bandwidth));
    for (let i = 0; i < count; i++) {
      let topIdx = -1;
      for (let k = 0; k < series.length; k++) {
        if ((series[k].data[i] ?? 0) > 0) topIdx = k;
      }
      let sum = 0;
      for (let k = 0; k < series.length; k++) {
        const value = series[k].data[i] ?? 0;
        if (value <= 0) continue;
        const from = yOf(sum) - (sum > 0 ? BAR_GAP : 0);
        sum += value;
        const to = yOf(sum);
        if (from - to < 0.5) continue;
        bars.push({
          seriesIndex: k,
          pointIndex: i,
          path: barPath(centerX(i) - barW / 2, from, to, barW, k === topIdx),
          value,
        });
      }
    }
  } else if (type === "bar") {
    const barW = Math.max(
      2,
      Math.min(BAR_MAX, (bandwidth - BAR_GAP * (series.length - 1)) / series.length)
    );
    const groupW = barW * series.length + BAR_GAP * (series.length - 1);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < series.length; k++) {
        const value = series[k].data[i];
        if (value === null || value === 0) continue;
        const barX = centerX(i) - groupW / 2 + k * (barW + BAR_GAP);
        bars.push({
          seriesIndex: k,
          pointIndex: i,
          path: barPath(barX, baseY, yOf(value), barW, true),
          value,
        });
      }
    }
  } else {
    for (let k = 0; k < series.length; k++) {
      const s = series[k];
      const pts = s.data.map((value, i) =>
        value === null ? null : { x: centerX(i), y: yOf(value) }
      );
      const dots: ChartLineShape["dots"] = [];
      for (let i = 0; i < count; i++) {
        const value = s.data[i];
        if (value === null) continue;
        const isolated =
          (i === 0 || s.data[i - 1] === null) && (i === count - 1 || s.data[i + 1] === null);
        if (count <= DOTS_UP_TO || isolated) {
          dots.push({
            pointIndex: i,
            cx: round1(centerX(i)),
            cy: round1(yOf(value)),
            value,
          });
        }
      }
      lines.push({
        seriesIndex: k,
        linePath: linePath(pts),
        areaPath: type === "area" ? areaPath(pts, baseY) : undefined,
        dots,
      });
    }
  }

  const columns: ChartColumn[] = x.map((label, i) => {
    let runningSum = 0;
    let anyVal = false;
    const values = series.map((s, k) => {
      const value = s.data[i];
      if (value !== null) {
        anyVal = true;
        runningSum += value;
      }
      const y =
        value === null ? null : round1(yOf(stacked ? runningSum : value));
      return { seriesIndex: k, name: s.name, value, y };
    });
    return {
      index: i,
      label,
      centerX: round1(centerX(i)),
      hitX: round1(left + i * step),
      hitWidth: round1(step),
      values,
      total: stacked && anyVal ? cleanZero(runningSum) : null,
    };
  });

  return {
    width: chartWidth,
    height: HEIGHT,
    left,
    right: RIGHT,
    top: TOP,
    bottom: BOTTOM,
    baseY: round1(baseY),
    domain,
    yTicks,
    xLabels,
    bars,
    lines,
    columns,
  };
}
