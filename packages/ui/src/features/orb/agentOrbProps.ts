import type { AgentOrbLook } from "./agentOrbLook";

export type AgentOrbProps = {
  look: AgentOrbLook;
  /** px. Tuned at 20, reads fine down to ~12. */
  size?: number;
  /** Tint. Omit to take the host's text colour. */
  color?: string;
  className?: string;
  label?: string;
};
