import type { Schedule } from "../schedules/types.ts";

// A schedule is a bot's when its runs arrive in the bot's own chat.
// It belongs with the bot, not with the project it is filed under.

type ScheduleLike = Pick<Schedule, "sessionMode" | "sessionId">;

export const isScheduleOf = (schedule: ScheduleLike, botSessionId: string): boolean =>
  !!botSessionId && schedule.sessionMode === "same" && schedule.sessionId === botSessionId;

/** The bot a schedule runs in, if it runs in one's chat. */
export function botOfSchedule<B extends { sessionId?: string }>(
  bots: readonly B[],
  schedule: ScheduleLike
): B | undefined {
  return bots.find((bot) => isScheduleOf(schedule, bot.sessionId ?? ""));
}

/** Soonest first, paused ones last. */
export const bySchedule = (
  a: Pick<Schedule, "enabled" | "nextRunAt">,
  b: Pick<Schedule, "enabled" | "nextRunAt">
): number => Number(b.enabled) - Number(a.enabled) || a.nextRunAt - b.nextRunAt;

export function botSchedulesOf(schedules: readonly Schedule[], botSessionId: string): Schedule[] {
  return schedules.filter((a) => !a.archivedAt && isScheduleOf(a, botSessionId)).sort(bySchedule);
}
