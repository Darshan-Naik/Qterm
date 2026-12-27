import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_SCHEDULE_DRAFT,
  commitDraft,
  draftFromSchedule,
  expiresAtFor,
  parseCronPreset,
  scheduleFromDraft,
} from "./schedule.ts";

describe("automation schedule drafts", () => {
  it("reads presets back out of cron", () => {
    assert.deepEqual(parseCronPreset("5 9 * * *"), { preset: "daily", hour: 9, minute: 5 });
    assert.deepEqual(parseCronPreset("0 18 * * 1-5"), { preset: "weekdays", hour: 18, minute: 0 });
    assert.deepEqual(parseCronPreset("30 7 * * 3"), { preset: "weekly", hour: 7, minute: 30, weekday: 3 });
    assert.equal(parseCronPreset("*/5 * * * *"), null);
    assert.equal(parseCronPreset("0 25 * * *"), null);
  });

  it("round-trips a schedule through a draft", () => {
    for (const s of [
      { kind: "interval", everyMinutes: 45 },
      { kind: "interval", everyMinutes: 180 },
      { kind: "interval", everyMinutes: 20160 },
      { kind: "cron", expr: "15 8 * * *" },
      { kind: "cron", expr: "0 9 * * 1-5" },
      { kind: "cron", expr: "0 12 * * 5" },
      { kind: "cron", expr: "*/10 * * * *" },
    ] as const) {
      assert.deepEqual(scheduleFromDraft(draftFromSchedule(s)), s);
    }
    assert.deepEqual(draftFromSchedule(null), DEFAULT_SCHEDULE_DRAFT);
    const hours = draftFromSchedule({ kind: "interval", everyMinutes: 180 });
    assert.deepEqual([hours.every, hours.unit], ["3", "hours"]);
  });

  it("clamps numbers as they are used", () => {
    const draft = { ...DEFAULT_SCHEDULE_DRAFT, preset: "daily" as const, time: "" };
    assert.deepEqual(scheduleFromDraft(draft), { kind: "cron", expr: "0 9 * * *" });
    assert.equal(commitDraft({ ...DEFAULT_SCHEDULE_DRAFT, every: "0" }).every, "1");
    assert.equal(commitDraft({ ...DEFAULT_SCHEDULE_DRAFT, every: "99999", unit: "hours" }).every, "8760");
    assert.deepEqual(scheduleFromDraft({ ...DEFAULT_SCHEDULE_DRAFT, every: "", unit: "hours" }), {
      kind: "interval",
      everyMinutes: 60,
    });
  });

  it("works out when an automation stops", () => {
    assert.equal(expiresAtFor("never"), null);
    assert.equal(expiresAtFor("keep", 42), 42);
    assert.equal(expiresAtFor("1d", null, 0), 86_400_000);
  });
});
