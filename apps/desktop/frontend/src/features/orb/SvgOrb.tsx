import { cn } from "@/lib/utils";
import { motionPlayback, useMotionLevel } from "@/lib/motion";
import type { AgentOrbProps } from "./agentOrbProps";
import { Orb, type OrbLook } from "./Orb";

/** The looks drawn as SVG: idle, waiting, compacting, a shell tap. */
export function SvgOrb({ look, size = 16, color, className, label }: AgentOrbProps) {
  const { speed, frozen } = motionPlayback(useMotionLevel());
  const { still, density, ...orbLook } = look;
  return (
    <span className={cn("inline-flex shrink-0", className)} style={color ? { color } : undefined}>
      <Orb
        {...(orbLook as OrbLook)}
        density={density}
        size={size}
        speed={speed}
        paused={still || frozen}
        label={label}
      />
    </span>
  );
}
