import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { BotRowData } from "@/features/bots/types";
import { useOrchestratorsData } from "@/features/orchestrators";
import { isOver } from "@/features/schedules/scheduleRows";
import type { Schedule } from "@/features/schedules/types";
import { useBotJobs, useBots, useSchedules } from "@/queries";
import { useUI, type SessionInfo } from "@/store/ui";

/** Who runs a session that isn't the user's to drive. */
export type SessionLock = {
  kind: "bot" | "orchestrator";
  owner: string;
  /** A bot's own colour. */
  color?: string;
  /** The chat to open to reach it. */
  ownerSessionId?: string;
};

type RowFacts = {
  locks: ReadonlyMap<string, SessionLock>;
  /** Bots' own conversations: listed under Bots, not under Home. */
  botChats: ReadonlySet<string>;
  /** The schedule that runs in a session, the one that is on first. */
  schedules: ReadonlyMap<string, Schedule>;
};

const EMPTY: RowFacts = { locks: new Map(), botChats: new Set(), schedules: new Map() };
const FactsCtx = createContext<RowFacts>(EMPTY);

/**
 * What the rows need to know of bots, teams and schedules, worked out once for
 * the whole sidebar: a row only looks itself up.
 */
export function SessionLocksProvider({ children }: { children: ReactNode }) {
  const { data: bots } = useBots();
  const { data: jobs } = useBotJobs();
  const { data: schedules } = useSchedules();
  const { orchestrators } = useOrchestratorsData();
  const sessions = useUI((s) => s.sessions);

  const facts = useMemo<RowFacts>(() => {
    const locks = new Map<string, SessionLock>();
    const botChats = new Set<string>();
    const byId = new Map<string, BotRowData>();
    for (const orchestrator of orchestrators) {
      const owner = orchestrator.title || "Orchestrator";
      const { leadSessionId } = orchestrator;
      if (leadSessionId) locks.set(leadSessionId, { kind: "orchestrator", owner });
      for (const m of orchestrator.members) {
        if (m.sessionId !== leadSessionId) {
          locks.set(m.sessionId, { kind: "orchestrator", owner, ownerSessionId: leadSessionId });
        }
      }
    }
    for (const bot of (bots as BotRowData[] | undefined) ?? []) {
      byId.set(bot.id, bot);
      if (!bot.sessionId) continue;
      botChats.add(bot.sessionId);
      locks.set(bot.sessionId, { kind: "bot", owner: bot.name, color: bot.color });
    }
    for (const job of (jobs as { botId: string; sessionId?: string }[] | undefined) ?? []) {
      const bot = byId.get(job.botId);
      if (!bot || !job.sessionId) continue;
      locks.set(job.sessionId, { kind: "bot", owner: bot.name, color: bot.color, ownerSessionId: bot.sessionId });
    }
    for (const s of sessions) {
      if (!s.keptBy) continue;
      const bot = byId.get(s.keptBy);
      if (!bot) continue;
      locks.set(s.id, { kind: "bot", owner: bot.name, color: bot.color, ownerSessionId: bot.sessionId });
    }
    const running = new Map<string, Schedule>();
    for (const schedule of (schedules as Schedule[] | undefined) ?? []) {
      const { sessionId } = schedule;
      if (!sessionId || schedule.archivedAt || isOver(schedule)) continue;
      const before = running.get(sessionId);
      if (!before || (!before.enabled && schedule.enabled)) running.set(sessionId, schedule);
    }
    return { locks, botChats, schedules: running };
  }, [bots, jobs, schedules, orchestrators, sessions]);

  return <FactsCtx value={facts}>{children}</FactsCtx>;
}

const UNKNOWN_BOT: SessionLock = { kind: "bot", owner: "Bot" };
const UNKNOWN_TEAM: SessionLock = { kind: "orchestrator", owner: "Orchestrator" };

/** Who manages this session, or undefined when it is the user's. */
export function useSessionLock(
  session: Pick<SessionInfo, "id" | "botId" | "keptBy" | "createdBy">
): SessionLock | undefined {
  const lock = useContext(FactsCtx).locks.get(session.id);
  // Before the lists are in, the session itself says whose it is.
  if (lock) return lock;
  if (session.botId || session.keptBy || session.createdBy === "bot") return UNKNOWN_BOT;
  return session.createdBy === "orchestrator" ? UNKNOWN_TEAM : undefined;
}

/** Every session someone else runs, for filtering a whole list at once. */
export function useSessionLocks(): ReadonlyMap<string, SessionLock> {
  return useContext(FactsCtx).locks;
}

/** Session ids that are a bot's own conversation. */
export function useBotOwnSessionIds(): ReadonlySet<string> {
  return useContext(FactsCtx).botChats;
}

export function useSessionSchedule(sessionId: string): Schedule | undefined {
  return useContext(FactsCtx).schedules.get(sessionId);
}
