import { MockIcon } from "./MockIcon";

/** A session's glyph in the product pictures. No third-party product marks. */
export function MockAgentIcon({ agent, size = 14 }: { agent?: "agent"; size?: number }) {
  if (agent === "agent") return <MockIcon name="agent" size={size} className="text-[#d98b6a]" />;
  return <MockIcon name="terminal" size={size} className="opacity-60" />;
}
