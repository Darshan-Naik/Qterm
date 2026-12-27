import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cronInWords } from "./cronWords.ts";

describe("cron in words", () => {
  const cases: Record<string, string | null> = {
    "0 9 * * *": "At 9:00 AM, every day",
    "0 9 * * 1-5": "At 9:00 AM, Monday through Friday",
    "0 9 * * MON-FRI": "At 9:00 AM, Monday through Friday",
    "30 14 * * mon,wed": "At 2:30 PM, Monday and Wednesday",
    "0 9 * * 7": "At 9:00 AM, Sunday",
    "0 9 * * SAT-SUN": "At 9:00 AM, Saturday and Sunday",
    "0 9,17 * * *": "At 9:00 AM and 5:00 PM, every day",
    "0,30 9 * * 1": "At 9:00 AM and 9:30 AM, Monday",
    "* * * * *": "Every minute",
    "*/1 * * * *": "Every minute",
    "*/10 * * * *": "Every 10 minutes",
    "*/30 8-20 * * 1-5": "Every 30 minutes, 8:00 AM to 8:59 PM, Monday through Friday",
    "*/5 9 * * *": "Every 5 minutes, 9:00 AM to 9:59 AM",
    "*/5 */2 * * *": "Every 5 minutes, every 2 hours",
    "*/5 9,12 * * *": "Every 5 minutes, in the hours of 9:00 AM and 12:00 PM",
    "0 * * * *": "Every hour",
    "5 * * * *": "Every hour at 5 minutes past",
    "1 */3 * * *": "Every 3 hours at 1 minute past",
    "0 9-17 * * 1-5": "Every hour from 9:00 AM to 5:00 PM, Monday through Friday",
    "0 9-16/2 * * *": "Every 2 hours from 9:00 AM to 3:00 PM",
    "15,45 * * * *": "At 15 and 45 minutes past the hour",
    "0 9 1 * *": "At 9:00 AM, on day 1 of the month",
    "0 9 1,15 * *": "At 9:00 AM, on days 1 and 15 of the month",
    "0 9 */2 * *": "At 9:00 AM, every 2 days",
    "0 9 15 * 1": "At 9:00 AM, on day 15 of the month or on Monday",
    "0 9 1 JAN,jul *": "At 9:00 AM, on day 1 of the month, in January and July",
    "0 9 * 1-3 *": "At 9:00 AM, in January through March",
    "0 9 1 */3 *": "At 9:00 AM, on day 1 of the month, in January, April, July and October",
    "0 25 * * *": null,
    "0 9 * *": null,
    "0 9 * * MOO": null,
    "5/10 * * * *": null,
    "": null,
  };
  for (const [expr, words] of Object.entries(cases)) {
    it(expr || "(empty)", () => assert.equal(cronInWords(expr), words));
  }
});
