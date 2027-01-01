import { collectOrchestratorSessionIds, orchestratorsSnapshot } from "@/features/orchestrators/useOrchestrators";
import { inBotSpace } from "@/lib/botSpace";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import type { SessionInfo } from "@/store/types";

/**
 * The sessions with a row of their own among a project's: not the drawer's
 * terminals, what is in a bot's space, an orchestrator's sessions or an extension's background runs.
 */
export function listedSessions(sessions: readonly SessionInfo[]): SessionInfo[] {
  const inOrchestrators = collectOrchestratorSessionIds(orchestratorsSnapshot().orchestrators);
  return sessions.filter((s) => !isPanelTerminal(s) && !s.background && !inBotSpace(s) && !inOrchestrators.has(s.id));
}
