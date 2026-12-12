import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useBotJobs, useBots } from "@/queries";

export type SessionLock = { owner: string; color?: string };

type BotLite = { id: string; name: string; color?: string };
type JobLite = { botId: string; sessionId?: string };

const LocksCtx = createContext<ReadonlyMap<string, SessionLock>>(new Map());

/**
 * Which rail sessions a bot runs as its workers, built once for the whole
 * sidebar so rows only do a map lookup. Mirrors the main-process rule: a
 * session with a bot job is that bot's.
 */
export function SessionLocksProvider({ children }: { children: ReactNode }) {
  const { data: botsData } = useBots();
  const { data: jobsData } = useBotJobs();
  const locks = useMemo(() => {
    const bots = new Map<string, BotLite>();
    for (const bot of (botsData as BotLite[] | undefined) || []) bots.set(bot.id, bot);
    const out = new Map<string, SessionLock>();
    for (const job of (jobsData as JobLite[] | undefined) || []) {
      const bot = job.sessionId ? bots.get(job.botId) : undefined;
      if (bot && job.sessionId) out.set(job.sessionId, { owner: bot.name, color: bot.color });
    }
    return out;
  }, [botsData, jobsData]);
  return <LocksCtx.Provider value={locks}>{children}</LocksCtx.Provider>;
}

/** Who manages this session, or undefined when it is the user's. */
export function useSessionLock(sessionId: string): SessionLock | undefined {
  return useContext(LocksCtx).get(sessionId);
}
