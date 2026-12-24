import { Call } from "@wailsio/runtime";
import { getQueryData, useQuery } from "qortex-query-react";

const NO_FILES: string[] = [];

type HeldFiles = { version: number; items: string[] };
type VersionedFilesRes = { version: number; files: string[] | null };

/**
 * The project's files, for @ mentions. Uses versioned IPC so unchanged lists
 * return null and keep the held array reference intact.
 */
export function useProjectFiles(projectId: string | undefined, enabled: boolean): string[] {
  const key = ["project-files", projectId || ""] as const;
  const { data } = useQuery<HeldFiles>(key, {
    fetcher: async () => {
      if (!projectId) return { version: 0, items: NO_FILES };
      const held = getQueryData<HeldFiles>(key);
      const res = (await Call.ByName(
        "main.App.FsListFilesVersioned",
        projectId,
        held?.version ?? 0,
      )) as VersionedFilesRes | null;
      if (!res) return held ?? { version: 0, items: NO_FILES };
      if (res.files === null) {
        if (held && held.version === res.version) return held;
        const full = (await Call.ByName(
          "main.App.FsListFilesVersioned",
          projectId,
          0,
        )) as VersionedFilesRes | null;
        return { version: full?.version ?? res.version, items: full?.files ?? NO_FILES };
      }
      return { version: res.version, items: res.files ?? NO_FILES };
    },
    enabled: !!projectId && enabled,
    staleTime: 10_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  return data?.items ?? NO_FILES;
}
