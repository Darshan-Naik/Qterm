import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  areaPath,
  barPath,
  buildChartGeometry,
  computeNiceTicks,
  formatChartValue,
  linePath,
  parseChartSpec,
} from "./chatChart.ts";

describe("parseChartSpec", () => {
  it("parses standard multi-series line, area, and stacked bar charts", () => {
    const spec = parseChartSpec(
      JSON.stringify({
        type: "bar",
        title: "Latency",
        unit: "ms",
        x: ["Mon", "Tue", "Wed"],
        stacked: true,
        series: [
          { name: "p50", data: [120, 135, 128] },
          { name: "p95", data: [310, null, 365] },
        ],
      })
    );
    assert.ok(spec);
    assert.equal(spec.type, "bar");
    assert.equal(spec.title, "Latency");
    assert.equal(spec.unit, "ms");
    assert.equal(spec.stacked, true);
    assert.equal(spec.series.length, 2);
    assert.deepEqual(spec.series[1].data, [310, null, 365]);
  });

  it("disables stacking when any series has negative values or only one series", () => {
    const neg = parseChartSpec(
      JSON.stringify({
        type: "bar",
        x: ["A", "B"],
        stacked: true,
        series: [
          { name: "S1", data: [10, -5] },
          { name: "S2", data: [4, 2] },
        ],
      })
    );
    assert.ok(neg);
    assert.equal(neg.stacked, false);

    const single = parseChartSpec(
      JSON.stringify({
        type: "bar",
        x: ["A", "B"],
        stacked: true,
        series: [{ name: "S1", data: [10, 20] }],
      })
    );
    assert.ok(single);
    assert.equal(single.stacked, false);
  });

  it("parses legacy [{label, value}] and {labels, values} formats", () => {
    const arr = parseChartSpec(
      JSON.stringify([
        { label: "Alpha", value: 12 },
        { name: "Beta", count: 25 },
      ])
    );
    assert.ok(arr);
    assert.equal(arr.type, "bar");
    assert.deepEqual(arr.x, ["Alpha", "Beta"]);
    assert.deepEqual(arr.series[0].data, [12, 25]);

    const obj = parseChartSpec(
      JSON.stringify({
        type: "line",
        title: "Downloads",
        labels: ["Jan", "Feb", "Mar"],
        values: [100, 150, 220],
      })
    );
    assert.ok(obj);
    assert.equal(obj.type, "line");
    assert.equal(obj.title, "Downloads");
    assert.deepEqual(obj.x, ["Jan", "Feb", "Mar"]);
    assert.deepEqual(obj.series[0].data, [100, 150, 220]);
  });

  it("rejects invalid JSON, empty data, mismatched series lengths, and all-null data", () => {
    assert.equal(parseChartSpec("{not json"), null);
    assert.equal(parseChartSpec("[]"), null);
    assert.equal(
      parseChartSpec(JSON.stringify({ type: "bar", x: ["A", "B"], series: [{ name: "S", data: [1] }] })),
      null
    );
    assert.equal(
      parseChartSpec(
        JSON.stringify({ type: "line", x: ["A", "B"], series: [{ name: "S", data: [null, null] }] })
      ),
      null
    );
    assert.equal(
      parseChartSpec(JSON.stringify({ type: "pie", x: ["A"], series: [{ name: "S", data: [1] }] })),
      null
    );
  });
});

describe("chart geometry helpers", () => {
  it("computes 1-2-5 nice ticks covering the requested domain", () => {
    const { ticks, domain } = computeNiceTicks(0, 365, 5);
    assert.equal(domain[0], 0);
    assert.ok(domain[1] >= 365);
    assert.ok(ticks.length >= 3 && ticks.length <= 8);
    assert.equal(ticks[0], domain[0]);
    assert.equal(ticks[ticks.length - 1], domain[1]);

    const flat = computeNiceTicks(5, 5, 5);
    assert.ok(flat.domain[1] > flat.domain[0]);
  });

  it("builds bar, line, and area SVG paths including null gaps", () => {
    const b = barPath(10, 200, 100, 20, true);
    assert.ok(b.startsWith("M10,200") && b.endsWith("Z"));

    const l = linePath([{ x: 0, y: 10 }, { x: 10, y: 20 }, null, { x: 30, y: 5 }, { x: 40, y: 15 }]);
    assert.equal(l, "M0,10L10,20M30,5L40,15");

    const a = areaPath([{ x: 0, y: 10 }, { x: 10, y: 20 }, null, { x: 30, y: 5 }, { x: 40, y: 15 }], 100);
    assert.equal(a, "M0,10L10,20L10,100L0,100ZM30,5L40,15L40,100L30,100Z");
  });

  it("builds grouped bar, stacked bar, and area chart geometry with columns and totals", () => {
    const stackedSpec = parseChartSpec(
      JSON.stringify({
        type: "bar",
        x: ["Q1", "Q2"],
        stacked: true,
        series: [
          { name: "Web", data: [40, 50] },
          { name: "Mobile", data: [60, 70] },
        ],
      })
    )!;
    const stackedGeo = buildChartGeometry(stackedSpec);
    assert.equal(stackedGeo.bars.length, 4);
    assert.equal(stackedGeo.columns[0].total, 100);
    assert.equal(stackedGeo.columns[1].total, 120);
    assert.ok(stackedGeo.domain[1] >= 120);

    const areaSpec = parseChartSpec(
      JSON.stringify({
        type: "area",
        unit: "req/s",
        x: Array.from({ length: 30 }, (_, i) => `Day ${i + 1}`),
        series: [{ name: "Traffic", data: Array.from({ length: 30 }, (_, i) => 100 + i * 5) }],
      })
    )!;
    const areaGeo = buildChartGeometry(areaSpec);
    assert.equal(areaGeo.lines.length, 1);
    assert.ok(areaGeo.lines[0].areaPath && areaGeo.lines[0].areaPath.length > 0);
    // Wider, the plot grows and the height and margins stay, so its text keeps its size.
    const wide = buildChartGeometry(areaSpec, 1000);
    assert.equal(wide.width, 1000);
    assert.equal(wide.height, areaGeo.height);
    assert.equal(wide.left, areaGeo.left);
    assert.ok(wide.xLabels.length > areaGeo.xLabels.length);
    // Many x labels should be thinned so they don't collide.
    assert.ok(areaGeo.xLabels.length < 30);
    assert.equal(formatChartValue(1234.5, "ms"), "1,234.5 ms");
    assert.equal(formatChartValue(null, "ms"), "–");
  });
});
