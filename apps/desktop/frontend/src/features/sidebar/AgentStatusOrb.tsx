import { AgentOrb, ANIMATE_LOOK } from "@/features/orb";
import type { AnimateState } from "@/store/ui";

/** Statuses that replace the agent icon with an orb. Idle and none keep the icon. */
type LiveStatus = Exclude<AnimateState, "none" | "idle">;

const LABEL: Record<Exclude<AnimateState, "none">, string> = {
  thinking: "Agent working",
  searching: "Searching",
  tool_use: "Using a tool",
  editing: "Editing",
  running: "Running a command",
  background: "Running in the background",
  connecting: "Connecting",
  compacting: "Compacting context",
  action_required: "Needs input",
  task_complete: "Turn complete",
  idle: "Idle",
};

export function isLiveAgentStatus(state: AnimateState): state is LiveStatus {
  return state !== "none" && state !== "idle";
}

/**
 * Activity orb for a session's status. `color` tints it (the project
 * colour); a state that needs the user wears the waiting colour instead.
 */
export function AgentStatusOrb({
  state,
  size = 20,
  color,
}: {
  state: AnimateState;
  size?: number;
  color?: string;
}) {
  if (state === "none") return null;
  const tint =
    color ??
    (state === "action_required"
      ? "var(--color-status-waiting)"
      : state === "task_complete"
        ? "var(--color-status-success)"
        : "var(--color-status-running)");
  return (
    <AgentOrb look={ANIMATE_LOOK[state]} size={size} color={tint} label={LABEL[state]} className="shrink-0" />
  );
}
