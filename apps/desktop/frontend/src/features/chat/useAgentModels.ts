import { ChatSessionModels } from "../../../wailsjs/go/main/App";
import type { ChatModelOption } from "./types";
import { useQueryWhen } from "@/queries/useQueryWhen";

export type AgentModels = Record<string, ChatModelOption[]>;

const NO_MODELS: AgentModels = {};

/** What each agent last offered, keyed by adapter id. No session needed. */
export async function fetchAgentModels(): Promise<AgentModels> {
  const snap = await ChatSessionModels("");
  const out: AgentModels = {};
  for (const p of snap?.providers ?? []) {
    out[p.adapterId] = (p.models ?? []).map((m) => ({
      id: m.id,
      label: m.label,
      description: m.description || undefined,
      efforts: m.efforts ?? undefined,
      defaultEffort: m.defaultEffort || undefined,
      speeds: m.speeds ?? undefined,
      ultracode: m.ultracode || undefined,
      noAuto: m.noAuto || undefined,
    }));
  }
  return out;
}

/** Models per agent for pickers that run before a chat exists. */
export function useAgentModels(enabled = true): AgentModels {
  const { data } = useQueryWhen(["chat-known-models"], {
    fetcher: fetchAgentModels,
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return (data as AgentModels | undefined) ?? NO_MODELS;
}
