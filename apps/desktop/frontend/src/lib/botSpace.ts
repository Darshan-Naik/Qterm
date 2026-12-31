import { isScheduleOf } from "../features/bots/schedules.ts";
import type { Schedule } from "../features/schedules/types.ts";
import type { SessionInfo } from "../store/types.ts";
import { parseFileTab } from "./panelTabs.ts";
import { parseWorkspaceTab } from "./workspaceTabs.ts";

// A bot has a space of its own: its chat, the sessions that work for it, the
// schedules in its chat and the files in its folder. A tab in it is the bot's,
// whatever project it is filed under: it is named and coloured after the bot.

export type BotSpace<B> = {
  bots: readonly B[];
  jobs: readonly { botId: string; sessionId?: string }[];
  schedules: readonly Pick<Schedule, "id" | "sessionMode" | "sessionId">[];
  sessions: readonly (Pick<SessionInfo, "id" | "botId"> & Partial<SessionInfo>)[];
};

type BotLike = { id: string; sessionId?: string };

/** The bot whose space a tab is in, or undefined for one that is the user's. */
export function botOfTab<B extends BotLike>(tabId: string | null, space: BotSpace<B>): B | undefined {
  const { bots } = space;
  if (!tabId || bots.length === 0) return undefined;
  const file = parseFileTab(tabId);
  if (file) return bots.find((bot) => `/${file.path}`.includes(`/bots/${bot.id}/`));
  const tab = parseWorkspaceTab(tabId);
  if (tab) {
    const schedule = tab.kind === "schedule" ? space.schedules.find((s) => s.id === tab.id) : undefined;
    return schedule && bots.find((bot) => isScheduleOf(schedule, bot.sessionId ?? ""));
  }
  const botId =
    space.sessions.find((s) => s.id === tabId)?.botId || space.jobs.find((job) => job.sessionId === tabId)?.botId;
  return bots.find((bot) => bot.id === botId || bot.sessionId === tabId);
}

/** The sessions in a bot's space: its own chat and those that work for it. */
export function botSessionIds(bot: BotLike, { jobs, sessions }: Pick<BotSpace<BotLike>, "jobs" | "sessions">): Set<string> {
  const ids = new Set<string>();
  if (bot.sessionId) ids.add(bot.sessionId);
  for (const job of jobs) if (job.botId === bot.id && job.sessionId) ids.add(job.sessionId);
  for (const s of sessions) if (s.botId === bot.id) ids.add(s.id);
  return ids;
}
