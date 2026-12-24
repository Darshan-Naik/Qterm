import { collectOrchestratorSessionIds, orchestratorsSnapshot } from "@/features/orchestrators/useOrchestrators";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import type { SessionInfo } from "@/store/types";

/**
 * The sessions with a row of their own among a project's: not the drawer's
 * terminals, a bot's own chat, an orchestrator's sessions or an extension's background runs.
 */
export function listedSessions(sessions: readonly SessionInfo[]): SessionInfo[] {
  const inOrchestrators = collectOrchestratorSessionIds(orchestratorsSnapshot().orchestrators);
  return sessions.filter((s) => !isPanelTerminal(s) && !s.background && !s.botId && !inOrchestrators.has(s.id));
}
