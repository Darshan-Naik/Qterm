import { shortTokens } from "../../lib/formatTokens.ts";
import type { ChatTaskUsage } from "./types";

/** Model names carry a release date the reader doesn't need. */
const shortModel = (model: string): string => model.replace(/-\d{8}$/, "");

export function taskDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m ${seconds % 60}s` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

/**
 * A background task in a few parts: what kind of agent, on which model, and
 * what it has spent ("Explore", "claude-x", "12.4k tokens", "9 tool calls",
 * "1m 32s"). Whatever isn't known yet is left out.
 */
export function taskStats(parts: {
  agentType?: string;
  model?: string;
  usage?: ChatTaskUsage;
  /** Leave the time out where it's already shown. */
  withDuration?: boolean;
}): string[] {
  const out: string[] = [];
  if (parts.agentType) out.push(parts.agentType);
  if (parts.model) out.push(shortModel(parts.model));
  if (parts.usage) {
    out.push(`${shortTokens(parts.usage.tokens)} tokens`);
    out.push(`${parts.usage.toolUses} tool call${parts.usage.toolUses === 1 ? "" : "s"}`);
    if (parts.withDuration && parts.usage.durationMs > 0) out.push(taskDuration(parts.usage.durationMs));
  }
  return out;
}
