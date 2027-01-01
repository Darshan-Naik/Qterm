import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { shareOf, hasUsage, headlineWindow, orderReports, primaryReport, usageTone } from "./headline.ts";
import type { AgentUsageReport, UsageWindow } from "./types.ts";

const w = (label: string, usedPercent: number, kind?: UsageWindow["kind"], scoped = false): UsageWindow => ({
  label,
  usedPercent,
  kind,
  scoped,
});
const pick = (...windows: UsageWindow[]) => headlineWindow(windows)?.label ?? null;

describe("headlineWindow", () => {
  it("shows the current window", () => {
    assert.equal(pick(w("week", 60, "weekly"), w("5h", 10, "session")), "5h");
    assert.equal(pick(w("month", 5, "monthly"), w("day", 1, "daily")), "day");
  });
  it("shows a longer window once it is nearly spent and fuller", () => {
    assert.equal(pick(w("5h", 10, "session"), w("week", 85, "weekly")), "week");
    assert.equal(pick(w("5h", 95, "session"), w("week", 85, "weekly")), "5h");
    assert.equal(pick(w("5h", 20, "session"), w("week", 100, "weekly")), "week");
  });
  it("shows spend beyond the plan only once the plan is used up", () => {
    assert.equal(pick(w("5h", 20, "session"), w("extra", 90, "extra")), "5h");
    assert.equal(pick(w("5h", 100, "session"), w("extra", 5, "extra")), "extra");
    assert.equal(pick(w("5h", 100, "session")), "5h");
    assert.equal(pick(w("extra", 5, "extra")), "extra");
  });
  it("lets a one-model window speak only when there is nothing else", () => {
    assert.equal(pick(w("5h", 1, "session"), w("opus", 100, "weekly", true)), "5h");
    assert.equal(pick(w("a", 1, "monthly", true), w("b", 90, "monthly", true)), "b");
  });
  it("falls back to the fullest when nothing says what it measures", () => {
    assert.equal(pick(w("a", 3), w("b", 7)), "b");
    assert.equal(headlineWindow([]), null);
    assert.equal(headlineWindow(undefined), null);
  });
});

const report = (adapterId: string, percent: number | null, tokens = 0): AgentUsageReport => ({
  adapterId,
  name: adapterId,
  totals: {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    totalTokens: tokens,
    costUsd: null,
    sessions: 0,
  },
  byModel: [],
  daily: [],
  limits: percent === null ? null : { source: "live", windows: [w("5h", percent, "session")] },
  firstAt: null,
  lastAt: null,
});

describe("title bar order", () => {
  const reports = [report("a", null, 5), report("b", 10), report("c", 70), report("d", null, 9)];
  it("puts the agent in front first, then the fullest plan", () => {
    assert.deepEqual(orderReports(reports, "b").map((r) => r.adapterId), ["b", "c", "d", "a"]);
    assert.equal(primaryReport(reports, "b")?.adapterId, "b");
  });
  it("shows another agent's plan when the one in front has none", () => {
    assert.equal(primaryReport(reports, "d")?.adapterId, "c");
    assert.equal(primaryReport([reports[0]], "a"), null);
  });
  it("leaves out an agent with nothing to say", () => {
    assert.deepEqual([...reports, report("e", null)].filter(hasUsage).length, reports.length);
  });
  it("warns as a plan runs out", () => {
    assert.deepEqual([79, 80, 90].map(usageTone), ["ok", "warn", "danger"]);
  });
});

describe("shareOf", () => {
  it("is whole percents, and nothing of nothing", () => {
    assert.equal(shareOf(1, 3), 33);
    assert.equal(shareOf(0, 0), 0);
  });
});
