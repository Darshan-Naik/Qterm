import { toast } from "sonner";
import {
  ArchiveBotJob,
  CancelBotJob,
  DeleteBot,
  RestoreBotJob,
  SetBotRunAccess,
  StopAllBotJobs,
  StopBotRun,
  TakeOverBotJob,
} from "../../../wailsjs/go/main/App";
import { dropBotDrafts } from "@/lib/botTexts";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { focusSession } from "@/lib/sessions";
import { invalidateBots } from "@/queries";
import { openOrchestratorView } from "@/features/orchestrators/openOrchestratorView";
import type { BotJobData } from "./jobs";
import type { BotRun } from "./runs";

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

/** What can be done to a bot, its jobs and what it runs, the same from every list of them. */
export const botActions = {
  async cancelJob(job: BotJobData) {
    const ok = await confirm({
      title: `Cancel “${job.title || "this job"}”?`,
      description: "Its worker stops where it is, and the bot is told.",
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

  /** What a bot runs in a project. A team opens on its own tab. */
  openRun(run: BotRun) {
    if (run.team) openOrchestratorView(run.team.id);
    else void focusSession(run.sessionId, { mode: "preview" });
  },

  /** Take one over, or give it back. Either way it stays where it is and goes on. */
  async setRunAccess(sessionId: string, readOnly: boolean) {
    await attempt(() => SetBotRunAccess(sessionId, readOnly), "Could not change that");
  },

  async stopRun(sessionId: string) {
    await attempt(() => StopBotRun(sessionId), "Could not stop it");
  },

  async stopAll(bot: BotRef) {
    const ok = await confirm({
      title: `Stop everything “${bot.name}” is running?`,
      description: "Its jobs are cancelled, and what it runs in projects stops where it is.",
      confirmLabel: "Stop all",
      destructive: true,
    });
    if (ok) await attempt(() => StopAllBotJobs(bot.id), "Could not stop everything");
  },

  async deleteBot(bot: BotRef): Promise<boolean> {
    const ok = await confirm({
      title: `Delete “${bot.name}”?`,
      description:
        "Its jobs stop, and its chat, schedules and jobs go with their sessions. What it runs in projects becomes yours. Its memory stays on disk.",
      confirmLabel: "Delete bot",
      destructive: true,
    });
    if (!ok) return false;
    let deleted = false;
    await attempt(async () => {
      await DeleteBot(bot.id);
      await dropBotDrafts(bot.id);
      deleted = true;
    }, "Could not delete bot");
    return deleted;
  },
};
