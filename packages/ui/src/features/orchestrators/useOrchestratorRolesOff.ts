import { OrchestratorRolesOff } from "../../../wailsjs/go/main/App";
import { useQueryWhen } from "@/queries/useQueryWhen";

const NONE: string[] = [];

/** The roles a project's new orchestrators start without. "" is Home. */
export function useOrchestratorRolesOff(projectId: string, enabled = true): string[] {
  const { data } = useQueryWhen<string[]>(["orchestrator-roles-off", projectId], {
    fetcher: async () => (await OrchestratorRolesOff(projectId)) ?? NONE,
    enabled,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return data ?? NONE;
}
