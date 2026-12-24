import type { AgentOrbProps } from "./agentOrbProps";
import { DottedOrb } from "./DottedOrb";
import { SvgOrb } from "./SvgOrb";

/**
 * The orb for a look, drawn by the app itself. Needs nothing of the app
 * around it, so a window that loads only its own page can use it.
 */
export function LookOrb(props: AgentOrbProps) {
  return "dotted" in props.look ? <DottedOrb {...props} /> : <SvgOrb {...props} />;
}
