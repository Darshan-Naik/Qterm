import type { ScheduleTiming } from "./types";

export type TimingPreset = "interval" | "daily" | "weekdays" | "weekly" | "once" | "cron";

export type IntervalUnit = "minutes" | "hours";

/** Timing fields as typed: they stay text until used, so one can be cleared mid-edit. */
export type TimingDraft = {
  preset: TimingPreset;
  /** How often, in `unit`. */
  every: string;
  unit: IntervalUnit;
  /** "HH:MM", 24-hour, as a time field holds it. */
  time: string;
  weekday: number;
  /** "YYYY-MM-DD", the day a one-off runs at `time`. "" is tomorrow. */
  date: string;
  cronExpr: string;
};

export const TIMING_PRESETS: ReadonlyArray<readonly [TimingPreset, string]> = [
  ["interval", "Every"],
  ["daily", "Daily"],
  ["weekdays", "Weekdays"],
  ["weekly", "Weekly"],
  ["once", "Once"],
  ["cron", "Custom (cron)"],
];

export const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

const DEFAULT_EVERY = 30;
const DEFAULT_TIME = "09:00";
const DEFAULT_CRON = "0 9 * * 1-5";
/** A year, the longest interval the scheduler takes. */
const MAX_MINUTES = 365 * 24 * 60;
const UNIT_MINUTES: Record<IntervalUnit, number> = { minutes: 1, hours: 60 };

export const DEFAULT_TIMING_DRAFT: TimingDraft = {
  preset: "interval",
  every: String(DEFAULT_EVERY),
  unit: "minutes",
  time: DEFAULT_TIME,
  weekday: 1,
  date: "",
  cronExpr: DEFAULT_CRON,
};

export function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const everyOf = (draft: TimingDraft): number =>
  clampInt(draft.every, 1, MAX_MINUTES / UNIT_MINUTES[draft.unit], draft.unit === "hours" ? 1 : DEFAULT_EVERY);

const timeOf = (draft: TimingDraft): string => (/^\d{2}:\d{2}$/.test(draft.time) ? draft.time : DEFAULT_TIME);

const pad = (n: number): string => String(n).padStart(2, "0");

/** A day as a date field holds it, in local time. */
export const dateField = (at: Date): string =>
  `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;

/** The draft's day; tomorrow while none is picked, since today's 9:00 has most likely been. */
export function dateOf(draft: TimingDraft, now = new Date()): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) return draft.date;
  return dateField(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
}

export function parseCronPreset(
  expr: string
): { preset: TimingPreset; hour: number; minute: number; weekday?: number } | null {
  const normalized = expr.trim().replace(/\s+/g, " ");
  const valid = (minute: number, hour: number) =>
    minute >= 0 && minute <= 59 && hour >= 0 && hour <= 23;
  const daily = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(normalized);
  if (daily && valid(Number(daily[1]), Number(daily[2]))) {
    return { preset: "daily", hour: Number(daily[2]), minute: Number(daily[1]) };
  }
  const weekdays = /^(\d{1,2}) (\d{1,2}) \* \* 1-5$/.exec(normalized);
  if (weekdays && valid(Number(weekdays[1]), Number(weekdays[2]))) {
    return { preset: "weekdays", hour: Number(weekdays[2]), minute: Number(weekdays[1]) };
  }
  const weekly = /^(\d{1,2}) (\d{1,2}) \* \* ([0-6])$/.exec(normalized);
  if (weekly && valid(Number(weekly[1]), Number(weekly[2]))) {
    return {
      preset: "weekly",
      hour: Number(weekly[2]),
      minute: Number(weekly[1]),
      weekday: Number(weekly[3]),
    };
  }
  return null;
}

/** The draft an existing schedule edits as; none gives the default. */
export function draftFromTiming(timing: ScheduleTiming | null | undefined): TimingDraft {
  if (timing?.kind === "interval") {
    const minutes = Math.max(1, timing.everyMinutes || DEFAULT_EVERY);
    const unit: IntervalUnit = minutes % 60 === 0 ? "hours" : "minutes";
    return { ...DEFAULT_TIMING_DRAFT, every: String(minutes / UNIT_MINUTES[unit]), unit };
  }
  if (timing?.kind === "cron") {
    const expr = timing.expr || DEFAULT_CRON;
    const parsed = parseCronPreset(expr);
    if (!parsed) return { ...DEFAULT_TIMING_DRAFT, preset: "cron", cronExpr: expr };
    return {
      ...DEFAULT_TIMING_DRAFT,
      preset: parsed.preset,
      time: `${pad(parsed.hour)}:${pad(parsed.minute)}`,
      weekday: parsed.weekday ?? DEFAULT_TIMING_DRAFT.weekday,
      cronExpr: expr,
    };
  }
  if (timing?.kind === "once") {
    const at = new Date(timing.at);
    return {
      ...DEFAULT_TIMING_DRAFT,
      preset: "once",
      date: dateField(at),
      time: `${pad(at.getHours())}:${pad(at.getMinutes())}`,
    };
  }
  return DEFAULT_TIMING_DRAFT;
}

/** The timing a draft runs on, out-of-range numbers clamped. */
export function timingFromDraft(draft: TimingDraft): ScheduleTiming {
  const [hour, minute] = timeOf(draft).split(":").map(Number);
  switch (draft.preset) {
    case "interval":
      return { kind: "interval", everyMinutes: everyOf(draft) * UNIT_MINUTES[draft.unit] };
    case "daily":
      return { kind: "cron", expr: `${minute} ${hour} * * *` };
    case "weekdays":
      return { kind: "cron", expr: `${minute} ${hour} * * 1-5` };
    case "weekly":
      return { kind: "cron", expr: `${minute} ${hour} * * ${draft.weekday}` };
    case "once":
      // No zone in the text, so it is read as the user's own time.
      return { kind: "once", at: new Date(`${dateOf(draft)}T${timeOf(draft)}`).getTime() };
    default:
      return { kind: "cron", expr: draft.cronExpr.trim() };
  }
}

/** Tidies the typed fields on blur, so they show what will run. */
export function commitDraft(draft: TimingDraft): TimingDraft {
  return { ...draft, every: String(everyOf(draft)), time: timeOf(draft) };
}

/** Whether a draft still says what a timing does, as far as its fields can. */
export function sameTiming(draft: TimingDraft, timing: ScheduleTiming): boolean {
  return JSON.stringify(timingFromDraft(draft)) === JSON.stringify(timingFromDraft(draftFromTiming(timing)));
}

export type ExpiryChoice = "keep" | "never" | "1d" | "7d" | "30d";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When a schedule stops; `keep` keeps the one it had. */
export function expiresAtFor(choice: ExpiryChoice, kept: number | null = null, now = Date.now()): number | null {
  switch (choice) {
    case "keep":
      return kept;
    case "1d":
      return now + DAY_MS;
    case "7d":
      return now + 7 * DAY_MS;
    case "30d":
      return now + 30 * DAY_MS;
    default:
      return null;
  }
}
