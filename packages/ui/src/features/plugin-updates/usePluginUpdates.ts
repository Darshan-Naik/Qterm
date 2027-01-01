import { setQueryData } from "qortex-query-react";
import { CheckAgentPluginUpdates } from "../../../wailsjs/go/main/App";
import type { PluginUpdate } from "./types";
import { useQueryWhen } from "@/queries/useQueryWhen";

export const pluginUpdatesKey = (cliID: string) => ["plugin-updates", cliID] as const;

// null when the provider can't check its plugins.
async function fetchPluginUpdates(cliID: string, fresh: boolean): Promise<PluginUpdate[] | null> {
  return ((await CheckAgentPluginUpdates(cliID, fresh)) ?? null) as PluginUpdate[] | null;
}

/** Newer versions of a provider's installed plugins. Main caches the check. */
export function usePluginUpdates(cliID: string, enabled = true) {
  return useQueryWhen(pluginUpdatesKey(cliID), {
    fetcher: () => fetchPluginUpdates(cliID, false),
    enabled: enabled && !!cliID,
    staleTime: 5 * 60_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
}

/** Check again now, skipping main's cached answer. */
export async function recheckPluginUpdates(cliID: string) {
  setQueryData(pluginUpdatesKey(cliID), await fetchPluginUpdates(cliID, true));
}
