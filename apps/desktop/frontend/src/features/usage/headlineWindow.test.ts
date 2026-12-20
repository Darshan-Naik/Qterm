import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { headlineWindow } from "./headlineWindow.ts";
import type { UsageWindow } from "./types.ts";

const w = (label: string, usedPercent: number, extra: Partial<UsageWindow> = {}): UsageWindow => ({
  label,
  usedPercent,
  ...extra,
});

describe("headlineWindow", () => {
  it("is null without windows", () => {
    assert.equal(headlineWindow(undefined), null);
    assert.equal(headlineWindow([]), null);
  });

  it("falls back to the fullest when windows are untagged", () => {
    const windows = [w("A", 20), w("B", 70), w("C", 40)];
    assert.equal(headlineWindow(windows)?.label, "B");
  });

  it("headlines the current window over a fuller longer one below the warning line", () => {
    const windows = [w("Session", 30, { kind: "session" }), w("Week", 60, { kind: "weekly" })];
    assert.equal(headlineWindow(windows)?.label, "Session");
  });

  it("headlines a longer window once it is nearly spent and fuller", () => {
    const windows = [w("Session", 30, { kind: "session" }), w("Week", 85, { kind: "weekly" })];
    assert.equal(headlineWindow(windows)?.label, "Week");
  });

  it("ignores per-model windows while an account-wide one exists", () => {
    const windows = [
      w("Session", 10, { kind: "session" }),
      w("Week (Opus)", 95, { kind: "weekly", scoped: true }),
    ];
    assert.equal(headlineWindow(windows)?.label, "Session");
  });

  it("shows extra usage only once a plan window is spent", () => {
    const extra = w("Extra", 40, { kind: "extra" });
    assert.equal(headlineWindow([w("Session", 50, { kind: "session" }), extra])?.label, "Session");
    assert.equal(headlineWindow([w("Session", 100, { kind: "session" }), extra])?.label, "Extra");
  });

  it("shows the spent window when there is no extra usage", () => {
    const windows = [w("Session", 20, { kind: "session" }), w("Week", 100, { kind: "weekly" })];
    assert.equal(headlineWindow(windows)?.label, "Week");
  });

  it("shows extra usage when it is the only window", () => {
    assert.equal(headlineWindow([w("Extra", 5, { kind: "extra" })])?.label, "Extra");
  });
});
