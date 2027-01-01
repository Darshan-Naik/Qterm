import type { AnimateState } from "../store/types.ts";

/** Statuses that mean the agent, or something it left running, is at work. */
const WORKING_STATES: ReadonlySet<string> = new Set<AnimateState>([
  "thinking",
  "searching",
  "tool_use",
  "editing",
  "running",
  "background",
  "connecting",
  "compacting",
]);

export function isWorkingState(state: string | undefined): boolean {
  return !!state && WORKING_STATES.has(state);
}
