import { useState } from "react";
import { useChatDefaults, type ChatChoices } from "@/features/chat";
import { useInstalledAdapters, type AgentUse } from "@/hooks/useInstalledAdapters";
import { readDeviceJSON, writeDeviceJSON } from "@/lib/deviceStore";
import type { NewChatDraft } from "./newChatDraft";
import { choiceKey, startingChoices, storedSessionAgent, type NewChatKind } from "./newChatMemory";

const MEMORY_KEY = "qterm.newChat";

const USE: Record<NewChatKind, AgentUse> = { session: "any", automation: "chat", orchestrator: "crew", bot: "crew" };

/** Who the New tab's work goes to, and the mode, model and effort it starts on. */
export function useNewChatAgent(draft: NewChatDraft, setDraft: (patch: Partial<NewChatDraft>) => void) {
  const { kind } = draft;
  const { adapters: options, defaultAdapterId } = useInstalledAdapters(true, USE[kind]);
  const [lastForSession] = useState(() => storedSessionAgent(readDeviceJSON<unknown>(MEMORY_KEY, null)));

  // The pick for this kind, else the default agent if installed, else any installed one.
  const picked = draft.agents[kind] ?? (kind === "session" ? lastForSession : "");
  const agent =
    options.find((a) => a.id === picked) ??
    options.find((a) => a.id === defaultAdapterId && a.installed) ??
    options.find((a) => a.installed) ??
    options[0];
  const pick = (id: string) => {
    setDraft({ agents: { ...draft.agents, [kind]: id } });
    if (kind === "session") writeDeviceJSON(MEMORY_KEY, { agents: { session: id } });
  };

  const adapterId = agent?.id ?? "";
  const defaults = useChatDefaults(adapterId);
  const key = choiceKey(kind, adapterId);
  const choices: ChatChoices = draft.choices[key] ?? startingChoices(kind, defaults);
  const setChoices = (next: ChatChoices) => setDraft({ choices: { ...draft.choices, [key]: next } });

  return { options, agent, pick, defaultAdapterId, defaults, choices, setChoices };
}
