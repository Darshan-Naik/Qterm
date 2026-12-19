import { useEffect } from "react";
import { useQuery } from "qortex-query-react";
import { ListUpdateRisk, ProjectScripts } from "../../../wailsjs/go/main/App";

const SCRIPTS_STALE_MS = 5_000;

/** What the project can run, ready-made commands included. Refreshed when the menu opens. */
export function useProjectScripts(projectId: string, dir: string, open: boolean) {
  const result = useQuery(["project-scripts", projectId, dir], {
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

/** Terminals running a command right now (refreshed each time the menu opens). */
export function useBusyTerminals(open: boolean) {
  const result = useQuery(["busy-terminals"], {
    fetcher: async () => {
      const risk = await ListUpdateRisk();
      return (risk?.busy ?? []).map((b) => String(b?.id || ""));
    },
    enabled: false,
    persist: false,
    staleTime: 0,
    refetchOnSubscribe: "always",
  });
  useEffect(() => {
    if (open) void result.refetch();
  }, [open]);
  return result;
}
