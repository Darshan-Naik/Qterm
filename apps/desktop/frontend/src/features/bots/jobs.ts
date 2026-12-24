// A bot's jobs as every list of them reads them: which are going, which need
// the user, what order they come in. Pure, so the lists can't disagree.

export type BotJobData = {
  id: string;
  botId: string;
  projectId?: string;
  title: string;
  status: string;
  sessionId?: string;
  question?: string;
  result?: string;
  createdAt?: string;
  startedAt?: number;
  endedAt?: number;
};

export type BotJobLook = { label: string; color?: string; order: number };

export const LIVE_BOT_JOB_STATUSES: ReadonlySet<string> = new Set(["queued", "running", "needs-you"]);

const LOOKS: Record<string, BotJobLook> = {
  "needs-you": { label: "Needs you", color: "var(--color-status-waiting)", order: 0 },
  running: { label: "Running", color: "var(--color-status-running)", order: 1 },
  queued: { label: "Queued", order: 2 },
  done: { label: "Done", color: "var(--color-status-done)", order: 3 },
  failed: { label: "Failed", color: "var(--destructive)", order: 4 },
  cancelled: { label: "Cancelled", order: 5 },
};

export const isLiveJob = (job: Pick<BotJobData, "status">): boolean => LIVE_BOT_JOB_STATUSES.has(job.status);

/**
 * Whether a job is stopped on something only the user can settle: an approval.
 * A question its worker asked goes to the bot.
 */
export const isJobWaitingOnUser = (job: Pick<BotJobData, "status" | "question">): boolean =>
  job.status === "needs-you" && !job.question?.trim();

export function botJobLook(job: Pick<BotJobData, "status" | "question">): BotJobLook {
  if (job.status === "needs-you" && !isJobWaitingOnUser(job)) {
    return { label: "Asking the bot", color: "var(--color-status-running)", order: 1 };
  }
  return LOOKS[job.status] ?? { label: job.status, order: 9 };
}

/** When a job last moved, ms epoch. */
export function botJobTime(job: BotJobData): number {
  if (job.endedAt) return job.endedAt;
  if (job.startedAt) return job.startedAt;
  const made = job.createdAt ? Date.parse(job.createdAt) : NaN;
  return Number.isFinite(made) ? made : 0;
}

/** One bot's jobs, what needs the user first, then going, then ended, newest first. */
export function botJobsOf(jobs: readonly BotJobData[], botId: string): BotJobData[] {
  return jobs
    .filter((j) => j.botId === botId)
    .sort((a, b) => botJobLook(a).order - botJobLook(b).order || botJobTime(b) - botJobTime(a));
}

export type BotJobCounts = { live: number; running: number; needsYou: number };

export function countBotJobs(jobs: readonly BotJobData[]): BotJobCounts {
  let live = 0;
  let needsYou = 0;
  for (const job of jobs) {
    if (!isLiveJob(job)) continue;
    live += 1;
    if (isJobWaitingOnUser(job)) needsYou += 1;
  }
  return { live, running: live - needsYou, needsYou };
}

/** The first line of a job's question or result with words in it, without its markdown marks. */
export function firstJobLine(text: string | undefined): string {
  for (const raw of (text ?? "").split("\n")) {
    const line = raw
      .trim()
      .replace(/^(#{1,6}|[-*>]|\d+\.)\s+/, "")
      .replace(/(\*\*|__|`)/g, "")
      .trim();
    if (line) return line;
  }
  return "";
}
