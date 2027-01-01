import { useEffect } from "react";
import { fetchQuery } from "qortex-query-react";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { fetchPromptTags, NO_TAGS, type PromptTags } from "./promptSources";

const KEY = ["prompt-tags"];
const OPTIONS = { fetcher: fetchPromptTags, staleTime: 5_000, persist: true };

/**
 * The sessions, projects and agents a prompt can tag. Opens on the last
 * answer; `asking` (one is being named) reads them again.
 */
export function usePromptTags(enabled: boolean, asking = false): PromptTags {
  const { data } = useQueryWhen<PromptTags>(KEY, { ...OPTIONS, enabled });
  useEffect(() => {
    if (asking) fetchQuery(KEY, OPTIONS).catch(() => undefined);
  }, [asking]);
  return data ?? NO_TAGS;
}
