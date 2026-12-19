import type { AutomationSchedule } from "./types";

export type SchedulePreset = "interval" | "daily" | "weekdays" | "weekly" | "cron";

/** Schedule fields as typed: numbers stay text until used, so a field can be cleared mid-edit. */
export type ScheduleDraft = {
  preset: SchedulePreset;
  everyMinutes: string;
  hour: string;
  minute: string;
  weekday: number;
  cronExpr: string;
};

export const SCHEDULE_PRESETS: ReadonlyArray<readonly [SchedulePreset, string]> = [
  ["interval", "Every…"],
  ["daily", "Daily"],
  ["weekdays", "Weekdays"],
  ["weekly", "Weekly"],
  ["cron", "Cron"],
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
const DEFAULT_HOUR = 9;
const DEFAULT_CRON = "0 9 * * 1-5";
/** A week, the longest interval. */
const MAX_EVERY = 10080;

export const DEFAULT_SCHEDULE_DRAFT: ScheduleDraft = {
  preset: "interval",
  everyMinutes: String(DEFAULT_EVERY),
  hour: String(DEFAULT_HOUR),
  minute: "0",
  weekday: 1,
  cronExpr: DEFAULT_CRON,
};

export function clampInt(raw: string, min: number, max: number, fallback: number): number {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

export function parseCronPreset(
  expr: string
): { preset: SchedulePreset; hour: number; minute: number; weekday?: number } | null {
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
export function draftFromSchedule(schedule: AutomationSchedule | null | undefined): ScheduleDraft {
  if (schedule?.kind === "interval") {
    return {
      ...DEFAULT_SCHEDULE_DRAFT,
      everyMinutes: String(Math.max(1, schedule.everyMinutes || DEFAULT_EVERY)),
    };
  }
  if (schedule?.kind === "cron") {
    const expr = schedule.expr || DEFAULT_CRON;
    const parsed = parseCronPreset(expr);
    if (!parsed) return { ...DEFAULT_SCHEDULE_DRAFT, preset: "cron", cronExpr: expr };
    return {
      ...DEFAULT_SCHEDULE_DRAFT,
      preset: parsed.preset,
      hour: String(parsed.hour),
      minute: String(parsed.minute),
      weekday: parsed.weekday ?? DEFAULT_SCHEDULE_DRAFT.weekday,
      cronExpr: expr,
    };
  }
  return DEFAULT_SCHEDULE_DRAFT;
}

/** The schedule a draft runs on, out-of-range numbers clamped. */
export function scheduleFromDraft(draft: ScheduleDraft): AutomationSchedule {
  const hour = clampInt(draft.hour, 0, 23, DEFAULT_HOUR);
  const minute = clampInt(draft.minute, 0, 59, 0);
  switch (draft.preset) {
    case "interval":
      return { kind: "interval", everyMinutes: clampInt(draft.everyMinutes, 1, MAX_EVERY, DEFAULT_EVERY) };
    case "daily":
      return { kind: "cron", expr: `${minute} ${hour} * * *` };
    case "weekdays":
      return { kind: "cron", expr: `${minute} ${hour} * * 1-5` };
    case "weekly":
      return { kind: "cron", expr: `${minute} ${hour} * * ${draft.weekday}` };
    default:
      return { kind: "cron", expr: draft.cronExpr.trim() };
  }
}

/** Normalizes a number field on blur, so it shows what will run. */
export function commitDraftField(
  draft: ScheduleDraft,
  field: "everyMinutes" | "hour" | "minute"
): ScheduleDraft {
  const limits = {
    everyMinutes: [1, MAX_EVERY, DEFAULT_EVERY],
    hour: [0, 23, DEFAULT_HOUR],
    minute: [0, 59, 0],
  } as const;
  const [min, max, fallback] = limits[field];
  return { ...draft, [field]: String(clampInt(draft[field], min, max, fallback)) };
}

export type ExpiryChoice = "keep" | "never" | "1d" | "7d" | "30d";

const DAY_MS = 24 * 60 * 60 * 1000;

/** When an automation stops; `keep` keeps the one it had. */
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
