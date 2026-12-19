import { useEffect, useMemo } from "react";
import { invalidateQuery, useQuery } from "qortex-query-react";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import {
  AGENT_INSTALLS_CHANGED,
  fetchAgentInstalls,
  isAgentInstalled,
  type AgentInstall,
} from "@/lib/agentInstalls";
import { useAgentCLIs, useDisabledProviders } from "@/queries";

export type AgentAdapter = {
  id: string;
  name: string;
  chat: boolean;
  /** Its command-line tool is on this machine. */
  installed: boolean;
  /** What installs it, when the install check says. */
  installCommand?: string;
};

type CLIEntry = {
  id: string;
  name: string;
  available?: boolean;
  installed?: boolean;
  features?: { chat?: boolean };
};

const INSTALLS_KEY = ["agent-installs"];
let installsBound = false;

function bindInstallsRefresh() {
  if (installsBound) return;
  installsBound = true;
  // An agent is often installed outside the app: look again on focus.
  window.addEventListener("focus", () => invalidateQuery(INSTALLS_KEY));
  EventsOn(AGENT_INSTALLS_CHANGED, () => {
    invalidateQuery(INSTALLS_KEY);
    invalidateQuery(["agent-clis"]);
  });
}

/**
 * Agents a picker may offer: enabled agent providers, never the plain
 * terminal, each marked with whether its CLI is installed here.
 */
export function useAgentAdapters(enabled = true): AgentAdapter[] {
  useEffect(() => {
    if (enabled) bindInstallsRefresh();
  }, [enabled]);
  const { data: rawClis } = useAgentCLIs(enabled);
  const { data: disabled } = useDisabledProviders(enabled);
  const { data: installs } = useQuery(INSTALLS_KEY, {
    fetcher: () => fetchAgentInstalls(),
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });

  return useMemo(() => {
    const list = ((rawClis as CLIEntry[] | null | undefined) ?? []).filter(
      (c) => c.id && c.id !== "plain" && !(disabled && (disabled as Record<string, boolean>)[c.id])
    );
    const known = (installs as AgentInstall[] | null | undefined) ?? null;
    return list.map((c) => ({
      id: c.id,
      name: c.name || c.id,
      chat: Boolean(c.features?.chat),
      installed: isAgentInstalled(known, c),
      installCommand: known?.find((i) => i.adapterId === c.id)?.command,
    }));
  }, [rawClis, disabled, installs]);
}
