import type { AgentOrbLook } from "./agentOrbLook";

/**
 * What an agent is doing, in one word. Extensions key their own art on these
 * (`orbs.states`), so a name here is not free to change.
 */
export type ActivityState =
  | "idle"
  | "done"
  | "waiting"
  | "compacting"
  | "using"
  | "working"
  | "searching"
  | "connecting";

export type LoaderMotion = "spin" | "orbit" | "tick" | "pulse" | "squeeze";

/** How each state's loader moves. Settled ones hold still. */
export const LOADER_MOTION: Record<ActivityState, LoaderMotion | undefined> = {
  idle: undefined,
  done: undefined,
  // Not going round: it is the user's move.
  waiting: "pulse",
  // Drawn in, as the conversation is.
  compacting: "squeeze",
  // A command: ticks round like a clock.
  using: "tick",
  working: "spin",
  searching: "orbit",
  connecting: "spin",
};

export function isActivityState(name: string): name is ActivityState {
  return Object.hasOwn(LOADER_MOTION, name);
}

/** The state an orb's look is showing. */
export function activityStateOf(look: AgentOrbLook): ActivityState {
  const name = "dotted" in look ? look.dotted : (look.state ?? "idle");
  if (name === "idle") return look.still ? "idle" : "done";
  // The orbs draw more than the app has a meaning for.
  return isActivityState(name) ? name : "connecting";
}
