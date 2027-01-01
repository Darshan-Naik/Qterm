import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { scheduleActivity, scheduleHint, scheduleState } from "./scheduleRows.ts";
import type { Schedule, ScheduleRun } from "./types.ts";

const schedule = (id: string, over: Partial<Schedule> = {}): Schedule => ({
  id,
  projectId: "p",
  name: id,
  prompt: "",
  timing: { kind: "interval", everyMinutes: 60 },
  sessionMode: "fresh",
  notify: "never",
  enabled: true,
  nextRunAt: 0,
  expiresAt: null,
  createdAt: 1,
  runs: [],
  ...over,
});
const run = (over: Partial<ScheduleRun>): ScheduleRun => ({
  id: "r",
  scheduledFor: 0,
  startedAt: 5,
  status: "completed",
  trigger: "schedule",
  ...over,
});

describe("schedule state", () => {
  it("is the latest run's while there is one going", () => {
    assert.equal(scheduleState(schedule("a", { runs: [run({ status: "running" })] })), "running");
    assert.equal(scheduleState(schedule("a", { enabled: false, runs: [run({ status: "waiting" })] })), "waiting");
    assert.equal(scheduleState(schedule("a", { runs: [run({ status: "failed" })] })), "scheduled");
    assert.equal(scheduleState(schedule("a", { enabled: false })), "paused");
  });

  it("says what a run is doing, else when the next one is", () => {
    const now = 1_700_000_000_000;
    assert.equal(scheduleHint(schedule("a", { runs: [run({ status: "running" })] }), now), "Running");
    assert.equal(scheduleHint(schedule("a", { enabled: false }), now), "Paused");
    assert.equal(scheduleHint(schedule("a", { nextRunAt: now + 18 * 60_000 }), now), "in 18m");
  });

  it("is done once a one-off's time has been", () => {
    const once = (over: Partial<Schedule>) => schedule("a", { timing: { kind: "once", at: 10 }, nextRunAt: 10, ...over });
    assert.equal(scheduleState(once({ enabled: false }), 20), "done");
    assert.equal(scheduleHint(once({ enabled: false }), 20), "Done");
    assert.equal(scheduleState(once({ enabled: false }), 5), "paused");
    assert.equal(scheduleState(once({}), 20), "scheduled");
    assert.equal(scheduleState(once({ enabled: false, runs: [run({ status: "running" })] }), 20), "running");
  });

  it("is dated by its latest run", () => {
    assert.equal(scheduleActivity(schedule("a")), 1);
    assert.equal(scheduleActivity(schedule("a", { runs: [run({ endedAt: 8 })] })), 8);
  });
});
