import { useMemo } from "react";
import { useTeamsData } from "@/features/teams/useTeams";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";
import { useAutomations } from "@/queries";
import { useUI } from "@/store/ui";

/** The project colour of each tab that has one: a session's, or its team's or automation's. */
export function useTabColors(tabIds: readonly string[]): ReadonlyMap<string, string> {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const { teams } = useTeamsData();
  const { data: automations } = useAutomations();

  return useMemo(() => {
    const projectOf = (tabId: string): string | undefined => {
      const tab = parseWorkspaceTab(tabId);
      if (tab?.kind === "team") return teams.find((t) => t.id === tab.id)?.projectId;
      if (tab?.kind === "automation") return (automations ?? []).find((a) => a.id === tab.id)?.projectId;
      return sessions.find((s) => s.id === tabId)?.projectId;
    };
    const out = new Map<string, string>();
    for (const tabId of tabIds) {
      const projectId = projectOf(tabId);
      const color = projectId && !isUnbound(projectId) && projects.find((p) => p.id === projectId)?.color;
      if (color) out.set(tabId, projectAccent(color));
    }
    return out;
  }, [tabIds, sessions, projects, teams, automations]);
}
