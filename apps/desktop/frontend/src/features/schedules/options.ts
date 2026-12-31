import type { ExpiryChoice } from "./timing.ts";

// How a schedule's settings are put, in its forms and on its page alike.

export const NOTIFY_LABELS: Record<string, string> = {
  "on-alert": "Only when the agent raises an alert",
  always: "Every time a run finishes",
  never: "Never",
};

export const SESSION_MODE_LABELS: Record<string, string> = {
  same: "One session, continued each run",
  fresh: "A new session each run",
};

export const EXPIRY_LABELS: Record<Exclude<ExpiryChoice, "keep">, string> = {
  "1d": "After 1 day",
  "7d": "After 7 days",
  "30d": "After 30 days",
  never: "Never",
};

/** What a new schedule starts on. */
export const DEFAULT_EXPIRY: ExpiryChoice = "7d";
