import { useQuery } from "qortex-query-react";
import { TeamRolesOff } from "../../../wailsjs/go/main/App";

const NONE: string[] = [];

/** The roles a project's new teams start without. "" is Home. */
export function useTeamRolesOff(projectId: string, enabled = true): string[] {
  const { data } = useQuery<string[]>(["team-roles-off", projectId], {
    fetcher: async () => (await TeamRolesOff(projectId)) ?? NONE,
    enabled,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return data ?? NONE;
}
