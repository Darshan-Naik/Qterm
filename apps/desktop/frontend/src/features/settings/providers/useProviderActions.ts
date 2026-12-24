import { useState } from "react";
import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import type { AgentCLI } from "@/lib/providers";
import { invalidateAgentCLIs } from "@/queries";
import {
  InstallAgentCLI,
  SaveDefaultAdapterID,
  SetProviderEnabled,
  UninstallAgentCLI,
} from "../../../../wailsjs/go/main/App";

/** Changing a provider: which one is busy, and what can be done to it. */
export function useProviderActions(onChanged: () => void) {
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = async (cli: AgentCLI, failed: string, work: () => Promise<unknown>) => {
    setBusyId(cli.id);
    try {
      await work();
    } catch (e) {
      toast.error(errorMessage(e, failed));
    } finally {
      setBusyId(null);
      invalidateAgentCLIs();
      onChanged();
    }
  };

  return {
    busyId,
    setEnabled: (cli: AgentCLI, enabled: boolean) =>
      run(cli, "Couldn't update the provider", () => SetProviderEnabled(cli.id, enabled)),
    makeDefault: (cli: AgentCLI) =>
      run(cli, "Couldn't change the default", () => SaveDefaultAdapterID(cli.id)),
    connect: (cli: AgentCLI) =>
      run(cli, "Couldn't connect", async () => {
        await InstallAgentCLI(cli.id);
        toast.success(`${cli.name} connected`);
      }),
    disconnect: async (cli: AgentCLI) => {
      const ok = await confirm({
        title: `Disconnect ${cli.name}?`,
        description: "Live status from its terminal sessions will stop.",
        confirmLabel: "Disconnect",
        destructive: true,
      });
      if (ok) await run(cli, "Couldn't disconnect", () => UninstallAgentCLI(cli.id));
    },
  };
}

export type ProviderActions = ReturnType<typeof useProviderActions>;
