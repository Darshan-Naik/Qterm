import { invalidateQuery } from "qortex-query-react";
import { ChatSessionModels } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { ChatModelOption } from "./types";
import { useQueryWhen } from "@/queries/useQueryWhen";

export type AgentModels = Record<string, ChatModelOption[]>;

const KNOWN_MODELS_KEY = ["chat-known-models"];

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

let subscribed = false;

/** An agent asked what it offers has answered. */
function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  EventsOn("chat:known-models", () => invalidateQuery(KNOWN_MODELS_KEY));
}

/** Models per agent for pickers that run before a chat exists. */
export function useAgentModels(enabled = true): AgentModels {
  ensureSubscribed();
  const { data } = useQueryWhen(KNOWN_MODELS_KEY, {
    fetcher: fetchAgentModels,
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return (data as AgentModels | undefined) ?? NO_MODELS;
}
