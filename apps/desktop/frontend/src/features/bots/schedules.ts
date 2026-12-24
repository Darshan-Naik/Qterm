import type { Automation } from "../automations/types.ts";

// A bot's schedule is an automation whose runs arrive in the bot's own chat.
// It belongs with the bot, not with the project it is filed under.

type ScheduleLike = Pick<Automation, "sessionMode" | "sessionId">;

export const isScheduleOf = (automation: ScheduleLike, botSessionId: string): boolean =>
  !!botSessionId && automation.sessionMode === "same" && automation.sessionId === botSessionId;

/** The bot an automation runs in, if it runs in one's chat. */
export function botOfAutomation<B extends { sessionId?: string }>(
  bots: readonly B[],
  automation: ScheduleLike
): B | undefined {
  return bots.find((bot) => isScheduleOf(automation, bot.sessionId ?? ""));
}

/** Soonest first, paused ones last. */
export const bySchedule = (
  a: Pick<Automation, "enabled" | "nextRunAt">,
  b: Pick<Automation, "enabled" | "nextRunAt">
): number => Number(b.enabled) - Number(a.enabled) || a.nextRunAt - b.nextRunAt;

export function botSchedulesOf(automations: readonly Automation[], botSessionId: string): Automation[] {
  return automations.filter((a) => !a.archivedAt && isScheduleOf(a, botSessionId)).sort(bySchedule);
}

/** A project's own automations: not archived, and not a bot's. */
export function projectAutomationsOf(
  automations: readonly Automation[],
  projectId: string,
  bots: readonly { sessionId?: string }[]
): Automation[] {
  return automations
    .filter((a) => a.projectId === projectId && !a.archivedAt && !botOfAutomation(bots, a))
    .sort(bySchedule);
}
