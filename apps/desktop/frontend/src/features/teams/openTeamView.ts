import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { teamTabId } from "@/lib/workspaceTabs";
import { teamsSnapshot } from "./useTeams";

/** Opens a team's tab in its project's workspace, or focuses the one already open. */
export function openTeamView(teamId: string, projectId?: string) {
  const id = teamId.trim();
  if (!id) return;
  const project = projectId ?? teamsSnapshot().teams.find((t) => t.id === id)?.projectId ?? "";
  openWorkspaceTab(teamTabId(id), project);
}
