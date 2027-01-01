import { useEffect } from "react";
import { invalidateQuery, setQueryData } from "qortex-query-react";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { callOn } from "./onMachine";

import type { AgentAccount } from "./agentAccountNames";

export * from "./agentAccountNames";

const KEY = "agent-accounts";
const asked = new Set<string>();

const keyOf = (machineId: string, adapterId: string) => [KEY, machineId, adapterId] as const;

/** Reads accounts again wherever they are shown: of one computer, or of all. */
export function invalidateAccounts(machineId?: string) {
  for (const key of asked) {
    const [computer, adapterId] = JSON.parse(key) as [string, string];
    if (machineId === undefined || machineId === computer) invalidateQuery([...keyOf(computer, adapterId)]);
  }
}

let subscribed = false;

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  EventsOn("agent-accounts:changed", () => invalidateAccounts(""));
  EventsOn("machine:agents", (machineId: string) => invalidateAccounts(machineId));
}

const fetchAccounts = async (machineId: string, adapterId: string, fresh: boolean) =>
  ((await callOn<AgentAccount[] | null>(machineId, "AgentAccounts", adapterId, fresh)) ?? []) as AgentAccount[];

/** An agent's accounts on a computer, its own login first. Undefined until known. */
export function useAgentAccounts(adapterId: string, machineId = "", enabled = true): AgentAccount[] | undefined {
  const on = enabled && !!adapterId;
  useEffect(() => {
    if (!on) return;
    ensureSubscribed();
    asked.add(JSON.stringify([machineId, adapterId]));
  }, [on, machineId, adapterId]);
  const { data } = useQueryWhen([...keyOf(machineId, adapterId)], {
    // A machine with an older Qterm has no such call, and so one login each.
    fetcher: () => fetchAccounts(machineId, adapterId, false).catch(() => [] as AgentAccount[]),
    enabled: on,
    staleTime: 30_000,
    refetchOnSubscribe: "always",
  });
  return data as AgentAccount[] | undefined;
}

/** Asks the agent again who is signed in. */
export async function recheckAccounts(adapterId: string, machineId = ""): Promise<AgentAccount[]> {
  const list = await fetchAccounts(machineId, adapterId, true);
  setQueryData([...keyOf(machineId, adapterId)], list);
  return list;
}
