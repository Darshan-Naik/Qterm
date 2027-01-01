import { invalidateQuery, useQuery } from "qortex-query-react";
import { ChatDefaults } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { sanitizeChatChoices, type ChatChoices } from "./chatChoices";

const CHAT_DEFAULTS_KEY = ["chat-defaults"];

const NONE: ChatChoices = {};

let subscribed = false;

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  EventsOn("chat-defaults:changed", () => invalidateQuery(CHAT_DEFAULTS_KEY));
}

export function invalidateChatDefaults() {
  invalidateQuery(CHAT_DEFAULTS_KEY);
}

/** What each agent's next chats start with: the mode, model and effort last chosen for it. */
export async function fetchChatDefaults(): Promise<Record<string, ChatChoices>> {
  const all = (await ChatDefaults()) ?? {};
  return Object.fromEntries(Object.entries(all).map(([id, choices]) => [id, sanitizeChatChoices(choices)]));
}

const NO_DEFAULTS: Record<string, ChatChoices> = {};

/** By adapter id. */
export function useAllChatDefaults(): Record<string, ChatChoices> {
  ensureSubscribed();
  const { data } = useQuery<Record<string, ChatChoices>>(CHAT_DEFAULTS_KEY, {
    fetcher: fetchChatDefaults,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return data ?? NO_DEFAULTS;
}

export function useChatDefaults(adapterId: string): ChatChoices {
  return useAllChatDefaults()[adapterId] ?? NONE;
}
