import type { ScheduleRun } from "./types.ts";

// The run history as its page tells it.

/** One that didn't simply finish: what "Needs a look" narrows to. */
export const isProblem = (run: ScheduleRun): boolean => run.status !== "completed" && run.status !== "running";

/** One that got as far as the agent. */
export const isStarted = (run: ScheduleRun): boolean => run.status !== "skipped-busy" && run.status !== "missed";

export type RunCounts = { started: number; finished: number; problems: number };

export function countRuns(runs: readonly ScheduleRun[]): RunCounts {
  const started = runs.filter(isStarted);
  return {
    started: started.length,
    finished: started.filter((r) => r.status === "completed").length,
    problems: runs.filter(isProblem).length,
  };
}

/** The day a run belongs under: "Today", "Yesterday", "Mon, Dec 21". */
export function dayLabel(ms: number, now: number): string {
  const day = new Date(ms).toDateString();
  const today = new Date(now);
  if (day === today.toDateString()) return "Today";
  if (day === new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1).toDateString()) return "Yesterday";
  return new Date(ms).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

export type RunDay = { day: string; runs: ScheduleRun[] };

/** Runs, newest first as they are kept, under the day each was due. */
export function runsByDay(runs: readonly ScheduleRun[], now: number): RunDay[] {
  const days: RunDay[] = [];
  for (const run of runs) {
    const day = dayLabel(run.scheduledFor || run.startedAt, now);
    const last = days[days.length - 1];
    if (last?.day === day) last.runs.push(run);
    else days.push({ day, runs: [run] });
  }
  return days;
}

/** What a run came to. An agent with nothing to say often answers with a dash alone, which says nothing. */
export function saysSomething(summary: string): boolean {
  return /[\p{L}\p{N}]/u.test(summary);
}
