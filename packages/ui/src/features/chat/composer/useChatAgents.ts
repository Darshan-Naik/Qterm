import { useMemo } from "react";
import { useAgentAdapters, type AgentAdapter } from "@/hooks/useAgentAdapters";
import { providerLabel } from "@/lib/providers";

/**
 * The agents a running chat's picker offers: its own, switched off in Settings
 * or not as the chat still runs on it, and those it can be moved to. A session
 * the app manages keeps the agent it was given.
 */
export function useChatAgents(adapterId: string, locked: boolean, machineId = ""): AgentAdapter[] {
  const inUse = useAgentAdapters(true, machineId);
  return useMemo(() => {
    const offered = inUse.filter((a) => a.id === adapterId || (!locked && a.chat));
    if (!adapterId || adapterId === "plain" || offered.some((a) => a.id === adapterId)) return offered;
    const own: AgentAdapter = {
      id: adapterId,
      name: providerLabel(adapterId),
      chat: true,
      appTools: false,
      terminalInstructions: false,
      installed: true,
      status: { label: "Switched off", tone: "muted" },
    };
    return [own, ...offered];
  }, [inUse, adapterId, locked]);
}
