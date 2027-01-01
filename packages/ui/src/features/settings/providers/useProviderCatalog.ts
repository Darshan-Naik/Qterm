import { useCallback, useEffect, useState } from "react";
import { useProviderUpdates, type ProviderUpdate } from "@/features/provider-updates";
import { rescanAgents, useAgentCatalog } from "@/hooks/useAgentAdapters";
import { useSettingsChanged } from "@/hooks/useSettingsChanged";
import type { AgentInstall } from "@/lib/agentInstalls";
import { callOn } from "@/lib/onMachine";
import type { AgentCLI } from "@/lib/providers";
import { invalidateAgentCLIs, invalidateMachineAgents, useMachineAgentInstalls, useMachineAgents, useOnMachine } from "@/queries";
import { DefaultAdapterID } from "../../../../wailsjs/go/main/App";

export type ProviderCatalog = {
  /** Undefined until the first answer. */
  clis: AgentCLI[] | undefined;
  installs: AgentInstall[] | null;
  disabled: Readonly<Record<string, boolean>>;
  defaultId: string;
  updates: readonly ProviderUpdate[];
  failed: boolean;
  /** Reads all of it again. */
  refresh: () => void;
  /** Looks for agents again, past every cache. */
  rescan: () => Promise<void>;
};

const NONE: Record<string, boolean> = {};
const NO_UPDATES: readonly ProviderUpdate[] = [];

/** The agents of this computer. */
function useProvidersHere(enabled: boolean): ProviderCatalog {
  const { clis, disabled = NONE, installs } = useAgentCatalog(enabled);
  const updates = useProviderUpdates(enabled).data?.providers ?? NO_UPDATES;
  const [defaultId, setDefaultId] = useState("");
  const refresh = useCallback(() => {
    invalidateAgentCLIs();
    if (enabled)
      void DefaultAdapterID()
        .then((id) => setDefaultId(id || ""))
        .catch(() => undefined);
  }, [enabled]);
  // The default falls to another agent when its own goes away.
  useEffect(() => {
    if (enabled)
      void DefaultAdapterID()
        .then((id) => setDefaultId(id || ""))
        .catch(() => undefined);
  }, [enabled, clis, disabled]);
  useSettingsChanged(refresh);
  return { clis, installs, disabled, defaultId, updates, failed: false, refresh, rescan: rescanAgents };
}

/** The agents of a machine of the user's, as its own app has them. */
function useProvidersThere(machineId: string): ProviderCatalog {
  const clis = useMachineAgents(machineId);
  const installs = useMachineAgentInstalls(machineId);
  const disabled = useOnMachine<Record<string, boolean> | null>(machineId, "DisabledProviders");
  const defaultId = useOnMachine<string>(machineId, "DefaultAdapterID");
  const updates = useOnMachine<{ providers: ProviderUpdate[] | null }>(machineId, "ProviderUpdates");
  const refresh = useCallback(() => invalidateMachineAgents(machineId), [machineId]);
  const rescan = useCallback(async () => {
    await callOn(machineId, "AgentCLIInstalls", true).catch(() => undefined);
    await callOn(machineId, "CheckProviderUpdates", "", true).catch(() => undefined);
    refresh();
  }, [machineId, refresh]);
  return {
    clis: (clis.data as AgentCLI[] | null | undefined) ?? undefined,
    // Until it is known, null: most are signed in already.
    installs: (installs.data as AgentInstall[] | null | undefined) ?? null,
    disabled: disabled.data ?? NONE,
    defaultId: defaultId.data ?? "",
    updates: updates.data?.providers ?? NO_UPDATES,
    failed: clis.isError,
    refresh,
    rescan,
  };
}

/** The agents of this computer, or with a `machineId` of that machine. */
export function useProviderCatalog(machineId = ""): ProviderCatalog {
  const here = useProvidersHere(!machineId);
  const there = useProvidersThere(machineId);
  return machineId ? there : here;
}
