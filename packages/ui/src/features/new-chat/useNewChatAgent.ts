import { useCallback, useMemo, useRef, useSyncExternalStore } from "react";
import type { AgentPick } from "@/features/agent-choices";
import type { ChatChoices } from "@/features/chat";
import { useAllChatDefaults } from "@/features/chat/useChatDefaults";
import { useInstalledAdapters, type AgentUse } from "@/hooks/useInstalledAdapters";
import { readDeviceJSON, writeDeviceJSON } from "@/lib/deviceStore";
import type { NewChatDraft } from "./newChatDraft";
import { choiceKey, startingChoices, storedSessionAgent, type NewChatKind } from "./newChatMemory";

const NO_CHOICES: ChatChoices = {};
const MEMORY_KEY = "qterm.newChat";

let lastSessionAgent = storedSessionAgent(readDeviceJSON<unknown>(MEMORY_KEY, null));
const agentListeners = new Set<() => void>();

/** Remembers the agent last picked for a user session so the next New tab starts on it. */
export function rememberSessionAgent(adapterId: string) {
  const id = adapterId.trim();
  if (!id || id === lastSessionAgent) return;
  lastSessionAgent = id;
  writeDeviceJSON(MEMORY_KEY, { agents: { session: id } });
  for (const fn of agentListeners) fn();
}

function subscribeSessionAgent(fn: () => void) {
  agentListeners.add(fn);
  return () => agentListeners.delete(fn);
}

function getSessionAgent() {
  return lastSessionAgent;
}

const USE: Record<NewChatKind, AgentUse> = { session: "any", schedule: "chat", orchestrator: "crew", bot: "crew" };

/** Who the New tab's work goes to, and the mode, model and effort it starts on. */
export function useNewChatAgent(draft: NewChatDraft, setDraft: (patch: Partial<NewChatDraft>) => void, machineId = "") {
  const { kind } = draft;
  const { adapters: options, defaultAdapterId } = useInstalledAdapters(true, USE[kind], machineId);
  const lastForSession = useSyncExternalStore(subscribeSessionAgent, getSessionAgent, getSessionAgent);

  // The pick for this kind, else the default agent if installed, else any installed one.
  const chosenId = draft.agents[kind] ?? (kind === "session" ? lastForSession : "");
  const agent =
    options.find((a) => a.id === chosenId) ??
    options.find((a) => a.id === defaultAdapterId && a.installed) ??
    options.find((a) => a.installed) ??
    options[0];
  const adapterId = agent?.id ?? "";
  const allDefaults = useAllChatDefaults();
  const defaults = allDefaults[adapterId] ?? NO_CHOICES;
  const key = choiceKey(kind, adapterId);
  const choices: ChatChoices = draft.choices[key] ?? startingChoices(kind, defaults);
  const setChoices = (next: ChatChoices) => setDraft({ choices: { ...draft.choices, [key]: next } });
  const latest = useRef({ draft, allDefaults });
  latest.current = { draft, allDefaults };

  /** An agent with the model and effort to start it on. How much it may do is its own pick, and stays. */
  const pick = useCallback(({ adapterId: id, model, effort }: AgentPick) => {
    const { draft, allDefaults } = latest.current;
    const nextKey = choiceKey(kind, id);
    const { permissionMode } = draft.choices[nextKey] ?? startingChoices(kind, allDefaults[id] ?? {});
    setDraft({
      agents: { ...draft.agents, [kind]: id },
      choices: {
        ...draft.choices,
        [nextKey]: {
          ...(permissionMode ? { permissionMode } : {}),
          ...(model ? { model } : {}),
          ...(effort ? { effort } : {}),
        },
      },
    });
    if (kind === "session") rememberSessionAgent(id);
  }, [kind, setDraft]);
  /** The same until something of it changes: the picker beside the box is memoised. */
  const picked = useMemo<AgentPick | null>(
    () => (adapterId ? { adapterId, model: choices.model, effort: choices.effort } : null),
    [adapterId, choices.model, choices.effort]
  );

  return { options, agent, pick, picked, defaults, choices, setChoices };
}
