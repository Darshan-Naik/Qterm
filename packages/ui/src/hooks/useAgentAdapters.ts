import { useEffect, useMemo } from "react";
import { invalidateQuery, setQueryData } from "qortex-query-react";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import {
  AGENT_INSTALLS_CHANGED,
  fetchAgentInstalls,
  isAgentInstalled,
  type AgentInstall,
} from "@/lib/agentInstalls";
import { agentStatus, type AgentStatusTone } from "@/lib/agentStatus";
import { agentsInUse, type AgentCLI } from "@/lib/providers";
import { invalidateAgentCLIs, invalidateMachineAgents, useAgentCLIs, useDisabledProviders, useMachineAgentInstalls, useMachineAgents, useOnMachine } from "@/queries";
import { useQueryWhen } from "@/queries/useQueryWhen";

export type AgentAdapter = {
  id: string;
  name: string;
  description?: string;
  chat: boolean;
  /** Its chat gets the app's own tools, so it can run a bot or join an orchestrator. */
  appTools: boolean;
  /** Takes the user's standing instructions in a terminal too, not only in a chat. */
  terminalInstructions: boolean;
  /** The permission modes its chats can be in. Absent for all. */
  permissionModes?: readonly string[];
  /** Its command-line tool is on this machine. */
  installed: boolean;
  /** What installs it, when the install check says. */
  installCommand?: string;
  /** Installed and signed in, in a few words. */
  status: { label: string; tone: AgentStatusTone };
};

const INSTALLS_KEY = ["agent-installs"];
let bound = false;

function bindRefresh() {
  if (bound) return;
  bound = true;
  // An agent is often installed or signed in to outside the app: look again
  // on focus.
  window.addEventListener("focus", () => {
    invalidateQuery(INSTALLS_KEY);
    invalidateAgentCLIs();
  });
  EventsOn(AGENT_INSTALLS_CHANGED, () => {
    invalidateQuery(INSTALLS_KEY);
    invalidateAgentCLIs();
  });
  EventsOn("providers:changed", invalidateAgentCLIs);
  EventsOn("machine:agents", (machineId: string) => invalidateMachineAgents(machineId));
}

export function toAgentAdapter(cli: AgentCLI, installs: AgentInstall[] | null): AgentAdapter {
  const install = installs?.find((i) => i.adapterId === cli.id);
  const installed = isAgentInstalled(installs, cli);
  return {
    id: cli.id,
    name: cli.name || cli.id,
    description: cli.description,
    chat: Boolean(cli.features?.chat),
    appTools: Boolean(cli.features?.appTools),
    terminalInstructions: Boolean(cli.features?.terminalInstructions),
    permissionModes: cli.permissionModes ?? undefined,
    installed,
    installCommand: install?.command || cli.installCommand,
    status: agentStatus(installed, install),
  };
}

/** Looks for agents again, past every cache. */
export async function rescanAgents(): Promise<void> {
  const list = await fetchAgentInstalls(true);
  if (list) setQueryData(INSTALLS_KEY, list);
  invalidateAgentCLIs();
}

/** Every agent CLI the app knows, with whether each is installed and signed in. */
export function useAgentCatalog(enabled = true) {
  useEffect(() => {
    if (enabled) bindRefresh();
  }, [enabled]);
  const clis = useAgentCLIs(enabled);
  const { data: disabled } = useDisabledProviders(enabled);
  const { data: installs } = useQueryWhen(INSTALLS_KEY, {
    fetcher: () => fetchAgentInstalls(),
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return {
    clis: (clis.data as AgentCLI[] | null | undefined) ?? undefined,
    disabled: disabled as Record<string, boolean> | undefined,
    installs: (installs as AgentInstall[] | null | undefined) ?? null,
  };
}

/**
 * Agents a picker may offer: installed here and switched on, never the plain
 * terminal. On a machine with none, the essential ones, marked as missing. With
 * `machineId` they are those on that machine of the user's, not on this one.
 */
export function useAgentAdapters(enabled = true, machineId = ""): AgentAdapter[] {
  const { clis, disabled, installs } = useAgentCatalog(enabled);
  const { data: there } = useMachineAgents(enabled ? machineId : "");
  const { data: installsThere } = useMachineAgentInstalls(enabled ? machineId : "");
  const { data: offThere } = useOnMachine<Record<string, boolean>>(enabled ? machineId : "", "DisabledProviders");
  return useMemo(
    () =>
      machineId
        ? agentsInUse((there as AgentCLI[] | null | undefined) ?? undefined, offThere ?? undefined).map((c) => 
            toAgentAdapter(c, (installsThere as AgentInstall[] | null | undefined) ?? null)
          )
        : agentsInUse(clis, disabled).map((c) => toAgentAdapter(c, installs)),
    [clis, disabled, installs, machineId, there, installsThere, offThere]
  );
}
