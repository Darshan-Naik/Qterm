import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_TIMING_DRAFT,
  commitDraft,
  dateOf,
  draftFromTiming,
  expiresAtFor,
  parseCronPreset,
  sameTiming,
  timingFromDraft,
} from "./timing.ts";

describe("timing drafts", () => {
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
      { kind: "once", at: new Date(2026, 0, 4, 15, 7).getTime() },
    ] as const) {
      assert.deepEqual(timingFromDraft(draftFromTiming(s)), s);
    }
    assert.deepEqual(draftFromTiming(null), DEFAULT_TIMING_DRAFT);
    const hours = draftFromTiming({ kind: "interval", everyMinutes: 180 });
    assert.deepEqual([hours.every, hours.unit], ["3", "hours"]);
  });

  it("clamps numbers as they are used", () => {
    const draft = { ...DEFAULT_TIMING_DRAFT, preset: "daily" as const, time: "" };
    assert.deepEqual(timingFromDraft(draft), { kind: "cron", expr: "0 9 * * *" });
    assert.equal(commitDraft({ ...DEFAULT_TIMING_DRAFT, every: "0" }).every, "1");
    assert.equal(commitDraft({ ...DEFAULT_TIMING_DRAFT, every: "99999", unit: "hours" }).every, "8760");
    assert.deepEqual(timingFromDraft({ ...DEFAULT_TIMING_DRAFT, every: "", unit: "hours" }), {
      kind: "interval",
      everyMinutes: 60,
    });
  });

  it("takes a one-off's day and time as the user's own, tomorrow until one is picked", () => {
    const draft = { ...DEFAULT_TIMING_DRAFT, preset: "once" as const, date: "2026-03-01", time: "18:30" };
    assert.deepEqual(timingFromDraft(draft), { kind: "once", at: new Date(2026, 2, 1, 18, 30).getTime() });
    assert.equal(dateOf({ ...draft, date: "" }, new Date(2026, 11, 31, 23, 0)), "2027-01-01");
  });

  it("knows a draft nobody changed, whatever its fields can't hold", () => {
    const timing = { kind: "once" as const, at: new Date(2026, 0, 4, 15, 7, 42).getTime() };
    assert.equal(sameTiming(draftFromTiming(timing), timing), true);
    assert.equal(sameTiming({ ...draftFromTiming(timing), time: "15:08" }, timing), false);
  });

  it("works out when a schedule stops", () => {
    assert.equal(expiresAtFor("never"), null);
    assert.equal(expiresAtFor("keep", 42), 42);
    assert.equal(expiresAtFor("1d", null, 0), 86_400_000);
  });
});
