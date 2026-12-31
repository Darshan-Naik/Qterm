import { useMemo } from "react";
import { useBotJobs } from "@/queries";
import { useUI } from "@/store/ui";
import { botPose, type BotPose } from "./botPose";
import { botJobsOf, countBotJobs, type BotJobData } from "./jobs";
import { botRunLook, type BotRun } from "./runs";
import { useBotRuns } from "./useBotRuns";

export type BotLive = {
  /** Newest first within what needs the user, what is going and what has ended. */
  jobs: BotJobData[];
  runs: BotRun[];
  /** Jobs and runs still going, those waiting on the user counted in. */
  live: number;
  needsYou: number;
  pose: BotPose;
};

/** What one bot is up to, the same wherever it is listed. */
export function useBotLive(bot: { id: string; sessionId?: string }): BotLive {
  const { data } = useBotJobs();
  const jobs = useMemo(() => botJobsOf((data as BotJobData[] | undefined) ?? [], bot.id), [data, bot.id]);
  const runs = useBotRuns(bot.id);
  // One number, so another session's status changes nothing here.
  const inRuns = useUI((s) => {
    let sum = 0;
    for (const run of runs) {
      const look = botRunLook(run, s.sessionStates[run.sessionId]);
      sum += (look.live ? 1 : 0) + (look.needsYou ? 1000 : 0);
    }
    return sum;
  });
  const chat = bot.sessionId ?? "";
  const session = useUI((s) => s.paneAnimations[chat]);
  const failed = useUI((s) => !!s.sessionStates[chat]?.failed);
  return useMemo(() => {
    const counts = countBotJobs(jobs);
    const live = counts.live + (inRuns % 1000);
    const needsYou = counts.needsYou + Math.floor(inRuns / 1000);
    return { jobs, runs, live, needsYou, pose: botPose({ session, failed, live, needsYou }) };
  }, [jobs, runs, inRuns, session, failed]);
}
