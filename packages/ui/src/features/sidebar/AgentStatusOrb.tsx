import { AgentOrb, ANIMATE_LOOK, LOOK_WAITING } from "@/features/orb";
import { isWorkingState } from "@/lib/workingStates";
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
 * colour); a failed turn wears the waiting orb rather than a done check.
 */
export function AgentStatusOrb({
  state,
  failed = false,
  size = 20,
  color,
}: {
  state: AnimateState;
  failed?: boolean;
  size?: number;
  color?: string;
}) {
  const showFailed = failed && state !== "action_required" && !isWorkingState(state);
  if (state === "none" && !showFailed) return null;
  const look = showFailed ? LOOK_WAITING : ANIMATE_LOOK[state as Exclude<AnimateState, "none">];
  const label = showFailed ? "Turn failed" : LABEL[state as Exclude<AnimateState, "none">];
  const tint =
    color ??
    (showFailed
      ? "var(--color-status-error)"
      : state === "action_required"
        ? "var(--color-status-waiting)"
        : state === "task_complete"
          ? "var(--color-status-success)"
          : "var(--color-status-running)");
  return (
    <AgentOrb look={look} size={size} color={tint} label={label} className="shrink-0" />
  );
}
