import { collectTeamSessionIds, teamsSnapshot } from "@/features/teams/useTeams";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import type { SessionInfo } from "@/store/types";

/**
 * The sessions with a row of their own among a project's: not the drawer's
 * terminals, a bot's own chat, a team's sessions or an extension's background runs.
 */
export function listedSessions(sessions: readonly SessionInfo[]): SessionInfo[] {
  const inTeams = collectTeamSessionIds(teamsSnapshot().teams);
  return sessions.filter((s) => !isPanelTerminal(s) && !s.background && !s.botId && !inTeams.has(s.id));
}
