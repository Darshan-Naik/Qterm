import { useMemo } from "react";
import { useBotJobs } from "@/queries";
import type { BotFaceBot } from "./BotFace";
import { BotListFace } from "./BotListFace";
import { botJobsOf, countBotJobs, type BotJobData } from "./jobs";

/**
 * A bot's face showing what it is doing and the mood it is in, for the places
 * that show one bot and have no other use for its jobs.
 */
export function LiveBotFace({
  bot,
  size,
}: {
  bot: BotFaceBot & { id: string; sessionId?: string };
  size?: number;
}) {
  const { data } = useBotJobs();
  const jobs = useMemo(
    () => countBotJobs(botJobsOf((data as BotJobData[] | undefined) ?? [], bot.id)),
    [data, bot.id]
  );
  return (
    <BotListFace
      bot={bot}
      sessionId={bot.sessionId ?? ""}
      liveJobs={jobs.live}
      needsYou={jobs.needsYou > 0}
      size={size}
    />
  );
}
