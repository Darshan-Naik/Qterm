import { WithTooltip } from "@/components/ui/tooltip";
import type { AnimateState } from "@/store/ui";
import { AgentIcon, agentLabel } from "./AgentIcon";
import { AgentStatusOrb, isLiveAgentStatus } from "./AgentStatusOrb";

/** Agent logo while idle. A live status replaces that logo with its orb. */
export function AgentMark({
  agent,
  state,
  failed = false,
  iconClassName,
  side = "right",
  orbSize,
  orbColor,
  label,
}: {
  agent?: string;
  state: AnimateState;
  failed?: boolean;
  iconClassName?: string;
  side?: "right" | "bottom" | "top";
  orbSize?: number;
  orbColor?: string;
  /** Tooltip while live; defaults to the agent's name. */
  label?: string;
}) {
  const live = failed || isLiveAgentStatus(state);
  const mark = live ? (
    <AgentStatusOrb state={state} failed={failed} size={orbSize} color={orbColor} />
  ) : (
    <AgentIcon agent={agent} className={iconClassName} />
  );
  if (!agent && !(live && label)) return mark;
  return (
    <WithTooltip label={live && label ? label : agentLabel(agent || "")} side={side}>
      <span className="inline-flex">{mark}</span>
    </WithTooltip>
  );
}
