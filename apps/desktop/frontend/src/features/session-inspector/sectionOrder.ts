import type { InspectorSectionId } from "./types.ts";

/** Every section, as they come before the user moves one. */
export const DEFAULT_ORDER: readonly InspectorSectionId[] = [
  "bot-soul",
  "bot-jobs",
  "bot-schedules",
  "bot-memory",
  "bot-files",
  "environment",
  "context",
  "usage",
  "changes",
  "connectors",
];

/**
 * A saved order, made whole: what it doesn't know is dropped, and a section
 * newer than it goes in after the one it follows by default.
 */
export function orderFrom(saved: readonly string[]): InspectorSectionId[] {
  const order = [...new Set(saved)].filter((id): id is InspectorSectionId =>
    (DEFAULT_ORDER as readonly string[]).includes(id)
  );
  DEFAULT_ORDER.forEach((id, i) => {
    if (!order.includes(id)) order.splice(i > 0 ? order.indexOf(DEFAULT_ORDER[i - 1]) + 1 : 0, 0, id);
  });
  return order;
}

/** The whole order after the sections on show were put in a new one: those that aren't stay where they were. */
export function withShown(order: readonly InspectorSectionId[], shown: readonly InspectorSectionId[]): InspectorSectionId[] {
  const next = [...shown];
  return order.map((id) => (shown.includes(id) ? next.shift()! : id));
}

/** One place up or down; the same order at either end. */
export function nudged<T>(order: readonly T[], id: T, by: -1 | 1): T[] {
  const from = order.indexOf(id);
  const to = from + by;
  const next = [...order];
  if (from < 0 || to < 0 || to >= order.length) return next;
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}
