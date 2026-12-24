import type { OrbState as DottedOrbState } from "thinking-orbs";
import type { AnimateState } from "@/store/ui";
import type { OrbLook } from "./orbCore";

export type { DottedOrbState };

/**
 * What an activity orb shows, as plain data. Two families:
 *   { state, variant }  the SVG orbs (idle, waiting, compacting, a shell tap)
 *   { dotted }          the canvas thought-orbs (connecting, searching, working)
 */
export type AgentOrbLook = (
  | Exclude<OrbLook, { state: "base" }>
  | { state?: undefined; dotted: DottedOrbState }
) & {
  /** Settled states hold still on their frame. */
  still?: boolean;
  /** Dot count as a multiple of the orb's tuned count. */
  density?: number;
};

export const LOOK_IDLE: AgentOrbLook = { state: "idle", still: true };
export const LOOK_DONE: AgentOrbLook = { state: "idle", variant: "blink" };
export const LOOK_WAITING: AgentOrbLook = { state: "waiting" };
export const LOOK_COMPACTING: AgentOrbLook = { state: "compacting" };
export const LOOK_COMMAND: AgentOrbLook = { state: "using", variant: "tap" };
export const LOOK_THINKING: AgentOrbLook = { dotted: "connecting" };
export const LOOK_SEARCHING: AgentOrbLook = { dotted: "searching" };
export const LOOK_WORKING: AgentOrbLook = { dotted: "working" };

/**
 * The state an orb is showing, as one word: what extension `orbs.states`
 * images are keyed on.
 *   idle · done · waiting · compacting · using · working · searching · connecting
 */
export function orbStateName(look: AgentOrbLook): string {
  if ("dotted" in look && look.dotted) return String(look.dotted);
  if (look.state === "idle") return look.still ? "idle" : "done";
  return String(look.state ?? "idle");
}

/** Session status to orb. `none` has no orb (the caller shows the agent icon). */
export const ANIMATE_LOOK: Record<Exclude<AnimateState, "none">, AgentOrbLook> = {
  // Mid-turn with nothing more specific: a constellation wiring itself.
  thinking: LOOK_THINKING,
  connecting: LOOK_THINKING,
  tool_use: LOOK_THINKING,
  editing: LOOK_THINKING,
  // A lookup: a scan sweeping a dotted globe.
  searching: LOOK_SEARCHING,
  // A shell command: a cursor glides about and clicks.
  running: LOOK_COMMAND,
  compacting: LOOK_COMPACTING,
  // Helpers out: particles on tilted orbits.
  background: LOOK_WORKING,
  // Blocked on the user.
  action_required: LOOK_WAITING,
  // Turn complete, your move: blinks now and then.
  task_complete: LOOK_DONE,
  idle: LOOK_IDLE,
};

// Tools that are a lookup rather than a change.
const SEARCH_TOOLS = new Set(["Read", "Glob", "Grep", "WebFetch", "WebSearch", "ToolSearch"]);
// Tools that run a shell command.
const SHELL_TOOLS = new Set(["Bash", "PowerShell", "Monitor"]);
// Tools that hand work to a sub-agent.
const AGENT_TOOLS = new Set(["Agent", "Task"]);

/** The orb for a running tool, by name. Anything unknown reads as thinking. */
export function toolOrbLook(tool: string | null | undefined): AgentOrbLook {
  if (!tool) return LOOK_THINKING;
  if (SHELL_TOOLS.has(tool)) return LOOK_COMMAND;
  if (AGENT_TOOLS.has(tool)) return LOOK_WORKING;
  if (SEARCH_TOOLS.has(tool)) return LOOK_SEARCHING;
  return LOOK_THINKING;
}
