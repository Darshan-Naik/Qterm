import { memo } from "react";
import { cn } from "@/lib/utils";
import { ActivityImage } from "./ActivityImage";
import { ActivityLoader } from "./ActivityLoader";
import { useActivityLook } from "./activityLook";
import { activityStateOf } from "./activityState";
import type { AgentOrbProps } from "./agentOrbProps";
import { DottedOrb } from "./DottedOrb";
import { SphereOrb } from "./SphereOrb";

export type { AgentOrbProps };

/**
 * What an agent is doing, drawn the way the user picked: an animated orb, the
 * loader that stands for it, or an extension's art, which leaves what it has no
 * image for to the orbs. The one component for it, in every window. All of them
 * draw in the host's text colour, so a caller tints with `color` (a project
 * colour, a status token), and follow the Motion setting: reduced halves the
 * speed, off holds still. Off-screen orbs stop their frame loops.
 */
export const AgentOrb = memo(function AgentOrb({ look, size = 16, color, className, label }: AgentOrbProps) {
  const { style, images, tint } = useActivityLook();
  const state = activityStateOf(look);
  const image = images?.[state];
  return (
    <span
      className={cn("inline-flex shrink-0", className)}
      style={color ? { color } : undefined}
      data-orb-state={state}
    >
      {image ? (
        <ActivityImage url={image} tint={tint} size={size} label={label} />
      ) : style === "loaders" ? (
        <ActivityLoader state={state} size={size} label={label} />
      ) : "dotted" in look ? (
        <DottedOrb look={look} size={size} color={color} label={label} />
      ) : (
        <SphereOrb look={look} size={size} label={label} />
      )}
    </span>
  );
});
