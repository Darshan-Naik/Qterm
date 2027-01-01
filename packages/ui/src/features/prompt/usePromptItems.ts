import { useEffect, useMemo } from "react";
import { fetchQuery } from "qortex-query-react";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { fetchPromptItems, type PromptNamesFound } from "./promptSources";

const NOTHING: PromptNamesFound = { commands: [], servers: [] };

const promptItemsQuery = (adapterId: string, folder: string) => ({
  key: ["prompt-items", adapterId, folder],
  options: {
    fetcher: () => fetchPromptItems(adapterId, folder),
    staleTime: 60_000,
    persist: true,
  },
});

/**
 * What a prompt to this agent in this folder can call by name, with no running
 * chat to ask. Opens on the last answer; `asking` (a name is being typed)
 * reads it again.
 */
export function usePromptItems(adapterId: string, folder: string, enabled: boolean, asking: boolean): PromptNamesFound {
  const { key, options } = promptItemsQuery(adapterId, folder);
  const { data } = useQueryWhen<PromptNamesFound>(key, { ...options, enabled });
  useEffect(() => {
    if (!enabled || !asking) return;
    const query = promptItemsQuery(adapterId, folder);
    fetchQuery(query.key, query.options).catch(() => undefined);
  }, [enabled, asking, adapterId, folder]);
  return useMemo(() => (enabled && data ? data : NOTHING), [enabled, data]);
}
