import { clock12 } from "./clock.ts";

// A cron expression as a person would say it: "At 9:00 AM, Monday through
// Friday". It covers what the scheduler runs (see internal/automations); null
// for anything it can't read, which is then shown as written.

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** More times of day than this read better as a rule than as a list. */
const MAX_TIMES = 6;

type Field = {
  any: boolean;
  /** n of a plain "*" + "/n". */
  every?: number;
  /** The one a-b or a-b/n the field is. */
  range?: { from: number; to: number; step: number };
  values: number[];
};

function parseField(text: string, min: number, max: number, names: readonly string[] = []): Field | null {
  const week = max === 6;
  const valueOf = (raw: string): number => {
    const named = names.findIndex((name) => name.slice(0, 3).toUpperCase() === raw.toUpperCase());
    if (named >= 0) return named + min;
    return /^\d+$/.test(raw) ? Number(raw) : NaN;
  };
  if (text === "*") return { any: true, values: [] };
  const parts = text.split(",");
  const values = new Set<number>();
  let every: number | undefined;
  let range: Field["range"];
  for (const part of parts) {
    const match = /^(\*|[^-/]+(?:-[^-/]+)?)(?:\/(\d+))?$/.exec(part);
    if (!match) return null;
    const [, base, rawStep] = match;
    const step = rawStep === undefined ? 1 : Number(rawStep);
    if (step < 1) return null;
    let from = min;
    let to = max;
    if (base !== "*") {
      const ends = base.split("-");
      if (ends.length === 1 && rawStep !== undefined) return null;
      from = valueOf(ends[0]);
      to = ends.length === 2 ? valueOf(ends[1]) : from;
      if (week && ends.length === 2 && to === 0 && from > 0) to = 7;
      if (!(from >= min && to <= (week ? 7 : max) && from <= to)) return null;
      if (ends.length === 2 && parts.length === 1) range = { from, to, step };
    } else if (parts.length === 1) {
      every = step;
    }
    for (let v = from; v <= to; v += step) values.add(week && v === 7 ? 0 : v);
  }
  return { any: every === 1, every, range, values: [...values].sort((a, b) => a - b) };
}

function list(items: string[]): string {
  if (items.length < 2) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** Three or more in a row read as a range: "Monday through Wednesday and Friday". */
function runs(values: readonly number[], nameOf: (v: number) => string): string {
  const out: string[] = [];
  for (let i = 0; i < values.length; ) {
    let end = i;
    while (values[end + 1] === values[end] + 1) end++;
    if (end - i >= 2) out.push(`${nameOf(values[i])} through ${nameOf(values[end])}`);
    else for (let j = i; j <= end; j++) out.push(nameOf(values[j]));
    i = end + 1;
  }
  return list(out);
}

const plural = (n: number, unit: string): string => (n === 1 ? unit : `${n} ${unit}s`);

function timePhrase(minute: Field, hour: Field): string {
  if (minute.values.length === 1) {
    const at = minute.values[0];
    const past = at === 0 ? "" : ` at ${at} minute${at === 1 ? "" : "s"} past`;
    if (hour.any) return `Every hour${past}`;
    if (hour.every) return `Every ${plural(hour.every, "hour")}${past}`;
    if (hour.range && hour.values.length > 2) {
      const last = hour.values[hour.values.length - 1];
      return `Every ${plural(hour.range.step, "hour")} from ${clock12(hour.values[0], at)} to ${clock12(last, at)}`;
    }
  }
  if (!minute.any && !hour.any && minute.values.length * hour.values.length <= MAX_TIMES) {
    return `At ${list(hour.values.flatMap((h) => minute.values.map((m) => clock12(h, m))))}`;
  }
  const often = minute.any
    ? "Every minute"
    : minute.every
      ? `Every ${plural(minute.every, "minute")}`
      : `At ${runs(minute.values, String)} minutes past the hour`;
  if (hour.any) return often;
  if (hour.every) return `${often}, every ${plural(hour.every, "hour")}`;
  if (hour.values.length === 1 || (hour.range && hour.range.step === 1)) {
    return `${often}, ${clock12(hour.values[0], 0)} to ${clock12(hour.values[hour.values.length - 1], 59)}`;
  }
  return `${often}, in the hours of ${list(hour.values.map((h) => clock12(h, 0)))}`;
}

function dayPhrase(dom: Field, dow: Field): string {
  // Sunday last, so a weekend stays together.
  const week = dow.values.map((v) => v || 7).sort((a, b) => a - b);
  const days = dow.any ? "" : runs(week, (v) => DAYS[v % 7]);
  if (dom.any) return days;
  const dates = dom.every
    ? `every ${plural(dom.every, "day")}`
    : `on day${dom.values.length === 1 ? "" : "s"} ${runs(dom.values, String)} of the month`;
  // With both set, a day that is either will do.
  return days ? `${dates} or on ${days}` : dates;
}

export function cronInWords(expr: string): string | null {
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const minute = parseField(fields[0], 0, 59);
  const hour = parseField(fields[1], 0, 23);
  const dom = parseField(fields[2], 1, 31);
  const month = parseField(fields[3], 1, 12, MONTHS);
  const dow = parseField(fields[4], 0, 6, DAYS);
  if (!minute || !hour || !dom || !month || !dow) return null;
  const time = timePhrase(minute, hour);
  const days = dayPhrase(dom, dow);
  const months = month.any ? "" : `in ${runs(month.values, (v) => MONTHS[v - 1])}`;
  const daily = !days && !months && time.startsWith("At ") && !minute.any && !hour.any ? "every day" : "";
  return [time, days || daily, months].filter(Boolean).join(", ");
}
