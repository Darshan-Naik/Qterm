import { isScheduleOf } from "../features/bots/schedules.ts";
import type { Schedule } from "../features/schedules/types.ts";
import type { SessionInfo } from "../store/types.ts";
import { parseFileTab } from "./panelTabs.ts";
import { parseWorkspaceTab } from "./workspaceTabs.ts";

// A bot has a space of its own: its chat, its workers, what it keeps to itself in
// a project, the schedules in its chat and the files in its folder. A tab in it is the bot's,
// whatever project it is filed under: it is named and coloured after the bot.

export type BotSpace<B> = {
  bots: readonly B[];
  schedules: readonly Pick<Schedule, "id" | "sessionMode" | "sessionId">[];
  sessions: readonly (Pick<SessionInfo, "id" | "botId" | "keptBy"> & Partial<SessionInfo>)[];
  teams: readonly { id: string; keptBy?: string }[];
};

type BotLike = { id: string; sessionId?: string };

/**
 * Whether a session is in a bot's space. The app says whose each one is
 * (internal/managed); every list of a project's sessions leaves these out.
 */
export const inBotSpace = (s: Pick<SessionInfo, "botId" | "keptBy">): boolean => !!s.botId || !!s.keptBy;

/** The bot whose space a tab is in, or undefined for one that is the user's. */
export function botOfTab<B extends BotLike>(tabId: string | null, space: BotSpace<B>): B | undefined {
  const { bots } = space;
  if (!tabId || bots.length === 0) return undefined;
  const file = parseFileTab(tabId);
  if (file) return bots.find((bot) => `/${file.path}`.includes(`/bots/${bot.id}/`));
  const tab = parseWorkspaceTab(tabId);
  if (tab?.kind === "orchestrator") {
    const keeper = space.teams.find((t) => t.id === tab.id)?.keptBy;
    return keeper ? bots.find((bot) => bot.id === keeper) : undefined;
  }
  if (tab) {
    const schedule = space.schedules.find((s) => s.id === tab.id);
    return schedule && bots.find((bot) => isScheduleOf(schedule, bot.sessionId ?? ""));
  }
  const session = space.sessions.find((s) => s.id === tabId);
  const botId = session?.botId || session?.keptBy;
  return bots.find((bot) => bot.id === botId || bot.sessionId === tabId);
}

/** The sessions in a bot's space. */
export function botSessionIds(bot: BotLike, { sessions }: Pick<BotSpace<BotLike>, "sessions">): Set<string> {
  const ids = new Set<string>();
  if (bot.sessionId) ids.add(bot.sessionId);
  for (const s of sessions) if (s.botId === bot.id || s.keptBy === bot.id) ids.add(s.id);
  return ids;
}

/**
 * The session to inspect while a tab in a bot's space is in front (a file in
 * its folder, a schedule on its chat, or a team it keeps): the last session
 * viewed in that bot's space, else the bot's own conversation.
 */
export function botSessionForTab<B extends BotLike>(
  tabId: string | null,
  lastSessionId: string | null,
  space: BotSpace<B>
): string | null {
  const bot = botOfTab(tabId, space);
  if (!bot) return null;
  if (lastSessionId && botSessionIds(bot, space).has(lastSessionId)) return lastSessionId;
  return bot.sessionId ?? null;
}
