import { useMemo } from "react";
import { filterActiveProviders } from "@/lib/providers";
import { useAgentAdapters, type AgentAdapter } from "./useAgentAdapters";

/**
 * Agents to offer where one is picked: enabled and installed, or the core
 * agents when nothing is installed yet. Uninstalled agents stay out of menus.
 */
export function useActiveAgentAdapters(enabled = true): AgentAdapter[] {
  const agents = useAgentAdapters(enabled);
  return useMemo(() => filterActiveProviders(agents), [agents]);
}
