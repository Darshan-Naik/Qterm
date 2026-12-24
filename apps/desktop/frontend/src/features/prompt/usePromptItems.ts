import { useMemo } from "react";
import { useQuery } from "qortex-query-react";
import { useEnabledRefetch } from "@/queries/enabledRefetch";
import { fetchPromptItems, type PromptNamesFound } from "./promptSources";

const NOTHING: PromptNamesFound = { commands: [], servers: [] };

/**
 * What a prompt to this agent in this folder can call by name, with no running
 * chat to ask. Opens on the last answer; `asking` (a name is being typed)
 * reads it again.
 */
export function usePromptItems(adapterId: string, folder: string, enabled: boolean, asking: boolean): PromptNamesFound {
  const key = `${adapterId} ${folder}`;
  const { data, refetch } = useQuery<PromptNamesFound>(["prompt-items", adapterId, folder], {
    fetcher: () => fetchPromptItems(adapterId, folder),
    enabled,
    staleTime: 60_000,
    persist: true,
  });
  useEnabledRefetch(enabled, refetch, key);
  useEnabledRefetch(enabled && asking, refetch);
  return useMemo(() => (enabled && data ? data : NOTHING), [enabled, data]);
}
