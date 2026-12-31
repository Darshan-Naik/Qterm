import { useMemo } from "react";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { useUI } from "@/store/ui";
import { botRunLook, botRunsOf, type BotRun, type BotRunLook } from "./runs";

/** What a bot keeps to itself in projects, newest first. */
export function useBotRuns(botId: string): BotRun[] {
  const sessions = useUI((s) => s.sessions);
  const { orchestrators } = useOrchestratorsData();
  return useMemo(() => botRunsOf(sessions, orchestrators, botId), [sessions, orchestrators, botId]);
}

/** How one stands right now. */
export function useBotRunLook(run: BotRun): BotRunLook {
  const blocked = useUI((s) => !!s.sessionStates[run.sessionId]?.blocked);
  const working = useUI((s) => !!s.sessionStates[run.sessionId]?.working);
  const status = useUI((s) => s.sessionStates[run.sessionId]?.status ?? "none");
  return useMemo(() => botRunLook(run, { blocked, working, status }), [run, blocked, working, status]);
}
