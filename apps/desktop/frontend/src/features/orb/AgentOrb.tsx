import { memo } from "react";
import { cn } from "@/lib/utils";
import { orbStateName } from "./agentOrbLook";
import type { AgentOrbProps } from "./agentOrbProps";
import { LookOrb } from "./LookOrb";
import { useExtensionOrbImage } from "./useExtensionOrbImages";

export type { AgentOrbProps };

/**
 * Animated activity orb. Both families draw in the host's text colour, so a
 * caller tints with `color` (a project colour, a status token). Follows the
 * Motion setting: reduced halves the speed, off holds it still. Off-screen
 * orbs stop their frame loops.
 */
export const AgentOrb = memo(function AgentOrb(props: AgentOrbProps) {
  const state = orbStateName(props.look);
  const image = useExtensionOrbImage(state);
  if (image) {
    const { size = 16, className, color, label } = props;
    return (
      <span className={cn("inline-flex shrink-0", className)} style={color ? { color } : undefined} data-orb-state={state}>
        <img src={image} alt={label ?? ""} draggable={false} style={{ width: size, height: size }} />
      </span>
    );
  }
  return <LookOrb {...props} />;
});
