import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countRuns, dayLabel, runsByDay, saysSomething } from "./runHistory.ts";
import type { ScheduleRun } from "./types.ts";

const now = new Date(2026, 11, 30, 10).getTime();
const at = (day: number, hour = 9) => new Date(2026, 11, day, hour).getTime();
const run = (id: string, scheduledFor: number, status = "completed"): ScheduleRun => ({
  id,
  scheduledFor,
  startedAt: scheduledFor,
  status,
  trigger: "scheduled",
});

describe("a schedule's runs", () => {
  it("counts what started, what finished and what needs a look", () => {
    const runs = [run("a", at(30), "running"), run("b", at(30)), run("c", at(29), "failed"), run("d", at(29), "missed")];
    assert.deepEqual(countRuns(runs), { started: 3, finished: 1, problems: 2 });
  });

  it("puts them under the day they were due", () => {
    const days = runsByDay([run("a", at(30)), run("b", at(30, 1)), run("c", at(29)), run("d", at(21))], now);
    assert.deepEqual(
      days.map((d) => [d.day, d.runs.map((r) => r.id).join("")]),
      [
        ["Today", "ab"],
        ["Yesterday", "c"],
        ["Mon, Dec 21", "d"],
      ]
    );
    assert.equal(dayLabel(new Date(2027, 0, 1).getTime(), now), "Fri, Jan 1");
  });

  it("knows a dash from an answer", () => {
    assert.equal(saysSomething("—"), false);
    assert.equal(saysSomething("PR 42 is ready"), true);
  });
});
