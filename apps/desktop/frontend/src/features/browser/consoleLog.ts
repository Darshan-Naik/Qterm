import type { ConsoleEntry } from "../../../bindings/qterm/internal/browser/models";

export type { ConsoleEntry };

export const isConsoleError = (entry: ConsoleEntry): boolean => entry.level === "error";

/** What the errors filter keeps: a warning is worth seeing beside them. */
export const isConsoleProblem = (entry: ConsoleEntry): boolean => entry.level === "error" || entry.level === "warn";

export function matchesConsole(entry: ConsoleEntry, needle: string): boolean {
  if (!needle) return true;
  return entry.text.toLowerCase().includes(needle) || !!entry.source?.toLowerCase().includes(needle);
}
