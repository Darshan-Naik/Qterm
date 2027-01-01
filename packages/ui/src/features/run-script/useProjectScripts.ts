import { useEffect } from "react";
import { ProjectScripts } from "../../../wailsjs/go/main/App";
import { useQueryWhen } from "@/queries/useQueryWhen";

const SCRIPTS_STALE_MS = 5_000;

export const scriptsKey = (projectId: string, dir: string) => ["project-scripts", projectId, dir];

/** What the project can run, ready-made commands included. Refreshed when the menu opens. */
export function useProjectScripts(projectId: string, dir: string, open: boolean) {
  const result = useQueryWhen(scriptsKey(projectId, dir), {
    fetcher: () => ProjectScripts(projectId, dir),
    enabled: !!projectId && !!dir,
    staleTime: SCRIPTS_STALE_MS,
    persist: false,
    refetchOnSubscribe: "stale",
  });
  useEffect(() => {
    if (open && projectId && dir) void result.refetch();
  }, [open, projectId, dir]);
  return result;
}
