import { motionPlayback, useMotionLevel } from "@/lib/motion";
import type { SphereLook } from "./agentOrbLook";
import { Orb, type OrbLook } from "./Orb";

/** The dot spheres: idle, done, waiting, compacting, a shell tap. */
export function SphereOrb({ look, size, label }: { look: SphereLook; size: number; label?: string }) {
  const { speed, frozen } = motionPlayback(useMotionLevel());
  const { still, ...orbLook } = look;
  return <Orb {...(orbLook as OrbLook)} size={size} speed={speed} paused={still || frozen} label={label} />;
}
