import { useEffect } from "react";
import { setQueryData, useQuery } from "qortex-query-react";
import { AgentCLIInstalls } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

export type AgentInstall = {
  adapterId: string;
  installed: boolean;
  command: string;
  /** Whether an installed CLI is signed in. */
  authStatus?: "connected" | "not-signed-in" | "unknown";
  authDetail?: string;
};

const KEY = ["agent-installs"] as const;

let subscribed = false;

// One listener for the app: main re-checks after an installer finishes and
// sends the fresh list, so every view updates without asking again.
function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  (EventsOn as any)("agent-installs:changed", (list: AgentInstall[] | null) => {
    setQueryData(KEY, list ?? []);
  });
}

/** Whether each agent's own CLI is installed, and how to install it. */
export function useAgentInstalls(enabled = true) {
  useEffect(() => {
    if (enabled) ensureSubscribed();
  }, [enabled]);
  return useQuery(KEY, {
    fetcher: async () => ((await AgentCLIInstalls(false)) ?? []) as AgentInstall[],
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
}

/** Install row for one agent, or undefined when the app can't install it. */
export function findInstall(list: AgentInstall[] | undefined, adapterId: string) {
  return list?.find((it) => it.adapterId === adapterId);
}
