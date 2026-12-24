import { toast } from "sonner";
import {
  ArchiveBotJob,
  CancelBotJob,
  DeleteBot,
  RestoreBotJob,
  StopAllBotJobs,
  TakeOverBotJob,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { focusSession } from "@/lib/sessions";
import { invalidateBots } from "@/queries";
import type { BotJobData } from "./jobs";

type BotRef = { id: string; name: string };

/** Runs a call, says why when it failed, and refreshes the lists either way. */
async function attempt<T>(run: () => Promise<T>, fallback: string): Promise<T | undefined> {
  try {
    return await run();
  } catch (e) {
    toast.error(errorMessage(e, fallback));
    return undefined;
  } finally {
    invalidateBots();
  }
}

/** What can be done to a bot and its jobs, the same from every list of them. */
export const botActions = {
  async cancelJob(job: BotJobData) {
    const ok = await confirm({
      title: `Cancel “${job.title || "this job"}”?`,
      description: "The worker will stop.",
      confirmLabel: "Cancel job",
      destructive: true,
    });
    if (ok) await attempt(() => CancelBotJob(job.id), "Could not cancel job");
  },

  async takeOverJob(job: BotJobData, botName: string) {
    const ok = await confirm({
      title: `Take over “${job.title || "this job"}”?`,
      description: `${botName} will stop managing it, and the session becomes yours.`,
      confirmLabel: "Take over",
    });
    if (!ok) return;
    const sessionId = await attempt(() => TakeOverBotJob(job.id), "Could not take over job");
    if (sessionId) void focusSession(sessionId);
  },

  /** No question first: it is the tidy-up for something finished, and it can be brought back. */
  async archiveJob(job: Pick<BotJobData, "id">) {
    await attempt(() => ArchiveBotJob(job.id), "Could not archive job");
  },

  /** Back among the bot's jobs; resolves to its worker's session. */
  restoreJob: (jobId: string) => attempt(() => RestoreBotJob(jobId), "Could not restore job"),

  async stopAll(bot: BotRef, running: number) {
    const ok = await confirm({
      title: `Stop all jobs for “${bot.name}”?`,
      description: `${running} running ${running === 1 ? "job" : "jobs"} will be cancelled.`,
      confirmLabel: "Stop all",
      destructive: true,
    });
    if (ok) await attempt(() => StopAllBotJobs(bot.id), "Could not stop jobs");
  },

  async deleteBot(bot: BotRef) {
    const ok = await confirm({
      title: `Delete “${bot.name}”?`,
      description:
        "Its running jobs stop, and its chat, schedules and jobs go with their sessions. Its memory stays on disk.",
      confirmLabel: "Delete bot",
      destructive: true,
    });
    if (ok) await attempt(() => DeleteBot(bot.id), "Could not delete bot");
  },
};
