import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatClock12,
  formatLastRun,
  formatNextRun,
  formatRunDuration,
  isScheduleRunning,
  runStatusLabel,
  timingLabel,
} from "./format.ts";

describe("schedules format helpers", () => {
  it("formats relative next-run times", () => {
    const now = 1_700_000_000_000;
    assert.equal(formatNextRun(0, now), "Not scheduled");
    assert.equal(formatNextRun(now - 120_000, now), "Due");
    assert.equal(formatNextRun(now + 20_000, now), "Soon");
    assert.equal(formatNextRun(now + 15 * 60_000, now), "in 15m");
    assert.equal(formatNextRun(now + 3 * 3600_000, now), "in 3h");
    assert.equal(formatNextRun(now + 72 * 3600_000, now), "in 3d");
  });

  it("says how long ago the last run was", () => {
    const now = 1_700_000_000_000;
    assert.equal(formatLastRun(now - 5_000, now), "Just now");
    assert.equal(formatLastRun(now - 12 * 60_000, now), "12m ago");
    assert.equal(formatLastRun(now - 72 * 3600_000, now), "3d ago");
  });

  it("formats 12-hour clock times and run durations", () => {
    const morning = new Date(2026, 0, 1, 9, 5, 0).getTime();
    const afternoon = new Date(2026, 0, 1, 15, 7, 0).getTime();
    const midnight = new Date(2026, 0, 1, 0, 0, 0).getTime();
    assert.equal(formatClock12(morning), "9:05 AM");
    assert.equal(formatClock12(afternoon), "3:07 PM");
    assert.equal(formatClock12(midnight), "12:00 AM");

    assert.equal(formatRunDuration(1000, 1400), "<1s");
    assert.equal(formatRunDuration(1000, 46_000), "45s");
    assert.equal(formatRunDuration(1000, 126_000), "2m 5s");
  });

  it("maps run statuses and detects running schedules", () => {
    assert.equal(runStatusLabel("running"), "Running");
    assert.equal(runStatusLabel("cancelled"), "Stopped");
    assert.equal(runStatusLabel("skipped-busy"), "Skipped: the session was busy");
    assert.equal(
      isScheduleRunning({
        runs: [{ id: "1", scheduledFor: 1, startedAt: 1, status: "running", trigger: "manual" }],
      }),
      true
    );
    assert.equal(
      isScheduleRunning({
        runs: [{ id: "1", scheduledFor: 1, startedAt: 1, status: "completed", trigger: "manual" }],
      }),
      false
    );
    assert.equal(timingLabel({ kind: "interval", everyMinutes: 60 }), "Every hour");
    assert.equal(timingLabel({ kind: "interval", everyMinutes: 45 }), "Every 45m");
    assert.equal(timingLabel({ kind: "interval", everyMinutes: 120 }), "Every 2 hours");
    assert.equal(timingLabel({ kind: "interval", everyMinutes: 2880 }), "Every 2 days");
    assert.equal(timingLabel({ kind: "cron", expr: "0 9 * * *" }), "Daily 9:00 AM");
    assert.equal(timingLabel({ kind: "cron", expr: "0 9 * * 1-5" }), "Weekdays 9:00 AM");
    assert.equal(timingLabel({ kind: "cron", expr: "30 15 * * 1" }), "Mon 3:30 PM");
    assert.equal(timingLabel({ kind: "cron", expr: "0 9,17 * * *" }), "At 9:00 AM and 5:00 PM, every day");
    assert.equal(timingLabel({ kind: "cron", expr: "nonsense" }), "Cron nonsense");
    const at = new Date(2026, 0, 4, 15, 0).getTime();
    assert.equal(timingLabel({ kind: "once", at }, new Date(2026, 0, 2).getTime()), "Once, Jan 4, 3:00 PM");
  });
});
