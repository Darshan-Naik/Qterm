import { useMemo } from "react";
import { useQuery } from "qortex-query-react";
import { useEnabledRefetch } from "@/queries/enabledRefetch";
import { PromptItems } from "../../../wailsjs/go/main/App";
import type { NamedItem } from "./invocations";

type Listed = { commands: (NamedItem & { argumentHint?: string; skill?: boolean })[]; servers: NamedItem[] };

const NOTHING: Listed = { commands: [], servers: [] };

/**
 * What a prompt to this agent in this folder can call by name, with no running
 * chat to ask. Opens on the last answer; `asking` (a name is being typed)
 * reads it again.
 */
export function usePromptItems(adapterId: string, folder: string, enabled: boolean, asking: boolean): Listed {
  const key = `${adapterId} ${folder}`;
  const { data, refetch } = useQuery<Listed>(["prompt-items", adapterId, folder], {
    fetcher: async () => {
      const res = await PromptItems(adapterId, folder);
      return { commands: res?.commands ?? [], servers: res?.servers ?? [] };
    },
    enabled,
    staleTime: 60_000,
    persist: true,
  });
  useEnabledRefetch(enabled, refetch, key);
  useEnabledRefetch(enabled && asking, refetch);
  return useMemo(() => (enabled && data ? data : NOTHING), [enabled, data]);
}
