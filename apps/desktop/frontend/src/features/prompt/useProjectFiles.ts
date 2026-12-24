import { getQueryData, useQuery } from "qortex-query-react";
import { fetchProjectFiles, type HeldFiles } from "./promptSources";

const NO_FILES: string[] = [];

/** The project's files, for @ mentions. */
export function useProjectFiles(projectId: string | undefined, enabled: boolean): string[] {
  const key = ["project-files", projectId || ""] as const;
  const { data } = useQuery<HeldFiles>(key, {
    fetcher: async () =>
      projectId ? fetchProjectFiles(projectId, getQueryData<HeldFiles>(key)) : { version: 0, items: NO_FILES },
    enabled: !!projectId && enabled,
    staleTime: 10_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  return data?.items ?? NO_FILES;
}
