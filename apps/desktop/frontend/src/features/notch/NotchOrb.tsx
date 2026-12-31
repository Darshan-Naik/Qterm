import { LOOK_DONE, LOOK_IDLE, LOOK_THINKING, LOOK_WAITING, type AgentOrbLook } from "@/features/orb/agentOrbLook";
import { AgentOrb } from "@/features/orb/AgentOrb";
import type { NotchTone } from "./notchView";

const LOOK: Record<NotchTone | "idle", AgentOrbLook> = {
  waiting: LOOK_WAITING,
  running: LOOK_THINKING,
  done: LOOK_DONE,
  idle: LOOK_IDLE,
};

/** The sidebar's status orb, for the states the notch tells apart. */
export function NotchOrb({ tone, color, size }: { tone: NotchTone | "idle"; color: string; size: number }) {
  return <AgentOrb look={LOOK[tone]} color={color} size={size} />;
}
