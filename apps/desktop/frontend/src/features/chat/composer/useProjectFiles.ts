import { useQuery } from "qortex-query-react";
import { FsListFiles } from "../../../../wailsjs/go/main/App";

const NO_FILES: string[] = [];

/**
 * The project's files, for @ mentions. Read the first time a mention starts
 * and again each time one does, so new files show up; the last list shows
 * meanwhile.
 */
export function useProjectFiles(projectId: string | undefined, enabled: boolean): string[] {
  const { data } = useQuery(["project-files", projectId || ""], {
    fetcher: () => FsListFiles(projectId || ""),
    enabled: !!projectId && enabled,
    staleTime: 10_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  return (data as string[] | undefined) ?? NO_FILES;
}
