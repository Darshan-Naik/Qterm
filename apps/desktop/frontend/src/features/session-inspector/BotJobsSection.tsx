import { useMemo } from "react";
import { CircleStop, X } from "lucide-react";
import { toast } from "sonner";
import { CancelBotJob, ClearBotJob } from "../../../wailsjs/go/main/App";
import {
  BOT_JOB_STATUS_LOOK,
  LIVE_BOT_JOB_STATUSES,
  useBotWorkerPane,
  type BotJobData,
} from "@/features/bots";
import { cn } from "@/lib/utils";
import { invalidateBots, useBotJobs } from "@/queries";

const iconButton =
  "inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-sidebar-accent hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

/** The jobs a bot has out; a job opens its worker beside the bot's chat. */
export function BotJobsSection({ botId, botSessionId }: { botId: string; botSessionId: string }) {
  const { data } = useBotJobs();
  const [, openWorker] = useBotWorkerPane(botSessionId);
  const jobs = useMemo(
    () =>
      (Array.isArray(data) ? (data as BotJobData[]) : [])
        .filter((j) => j.botId === botId)
        .sort(
          (a, b) =>
            (BOT_JOB_STATUS_LOOK[a.status]?.order ?? 9) - (BOT_JOB_STATUS_LOOK[b.status]?.order ?? 9)
        ),
    [data, botId]
  );

  if (jobs.length === 0) return <p className="py-1 text-[11.5px] text-muted-foreground">No jobs yet.</p>;

  return (
    <ul className="flex max-h-64 flex-col overflow-y-auto">
      {jobs.map((job) => {
        const live = LIVE_BOT_JOB_STATUSES.has(job.status);
        const look = BOT_JOB_STATUS_LOOK[job.status] ?? { label: job.status, order: 9 };
        return (
          <li
            key={job.id}
            className="group/row -mx-1.5 flex items-start gap-1 rounded-md px-1.5 py-1 hover:bg-sidebar-accent/50"
          >
            <button
              type="button"
              disabled={!job.sessionId}
              onClick={() => job.sessionId && openWorker(job.sessionId)}
              className="flex min-w-0 flex-1 flex-col text-left text-[12px]"
            >
              <span className="truncate">{job.title || "Job"}</span>
              <span className="flex min-w-0 items-baseline gap-1.5 text-[11px]">
                <span
                  className={cn("shrink-0", !look.color && "text-muted-foreground")}
                  style={look.color ? { color: look.color } : undefined}
                >
                  {look.label}
                </span>
                {job.status === "needs-you" && job.question ? (
                  <span className="truncate text-muted-foreground">{job.question}</span>
                ) : null}
              </span>
            </button>
            {live ? (
              <button
                type="button"
                aria-label="Cancel job"
                title="Cancel job"
                className={iconButton}
                onClick={() =>
                  void CancelBotJob(job.id).then(() => invalidateBots()).catch(fail("Could not cancel job"))
                }
              >
                <CircleStop className="size-3" />
              </button>
            ) : (
              <button
                type="button"
                aria-label="Clear job"
                title="Clear job"
                className={iconButton}
                onClick={() =>
                  void ClearBotJob(job.id).then(() => invalidateBots()).catch(fail("Could not clear job"))
                }
              >
                <X className="size-3" />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
