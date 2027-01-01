import { shortTokens } from "../../lib/formatTokens.ts";
import type { ChatAutoCompact } from "./types";

/** The sizes on offer; Go checks a choice against the same list (chat.AutoCompactWindows). */
export const AUTO_COMPACT_WINDOWS = [1_000_000, 500_000, 400_000, 300_000, 200_000] as const;

/** Left to the agent. */
export const AUTO_COMPACT_AGENT = 0;

export function compactLabel(size: number, autoCompact: ChatAutoCompact): string {
  if (size !== AUTO_COMPACT_AGENT) return shortTokens(size);
  return autoCompact.auto ? `Auto (${shortTokens(autoCompact.auto)})` : "Auto";
}

/** How far off it is, once the agent has said when it happens. */
export function compactNote(used: number, at: number | undefined): string {
  return at ? `${shortTokens(Math.max(0, at - used))} to go` : "Lower uses fewer tokens";
}
