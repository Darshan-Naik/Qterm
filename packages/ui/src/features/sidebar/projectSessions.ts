import { useMemo } from "react";
import { collectOrchestratorSessionIds, useOrchestratorsData } from "@/features/orchestrators";
import { inBotSpace } from "@/lib/botSpace";
import { isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { useUI, type SessionInfo } from "@/store/ui";
import { useBotOwnSessionIds } from "./SessionLocks";

/**
 * The sessions listed under a project, or under Home: not a team's, a panel's
 * terminals or a bot's own chat.
 */
export function useProjectSessions(projectId: string): SessionInfo[] {
  const all = useUI((s) => s.sessions);
  const { orchestrators } = useOrchestratorsData();
  const botChats = useBotOwnSessionIds();
  return useMemo(() => {
    const home = isUnbound(projectId);
    const inTeams = collectOrchestratorSessionIds(orchestrators);
    return all.filter(
      (s) =>
        !inTeams.has(s.id) &&
        !isPanelTerminal(s) &&
        !botChats.has(s.id) &&
        !inBotSpace(s) &&
        (home ? isUnbound(s.projectId) : s.projectId === projectId)
    );
  }, [all, orchestrators, botChats, projectId]);
}
