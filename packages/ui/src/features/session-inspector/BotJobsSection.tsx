import { Archive, CircleStop } from "lucide-react";
import {
  botActions,
  botJobLook,
  BotRunItem,
  isLiveJob,
  jobDetail,
  useBotLive,
} from "@/features/bots";
import { useSessionBeside } from "@/features/chat/useSessionBeside";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { stripInlineMarkdown } from "@/lib/inlineMarkdown";
import { inkOf } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { ArchivedBotJobs } from "./ArchivedBotJobs";
import { InspectorSection } from "./InspectorSection";
import { rowIconButton } from "./styles";

/** The jobs and project runs a bot has out; a job opens its worker beside the bot's chat. */
export function BotJobsSection({ botId, botSessionId }: { botId: string; botSessionId: string }) {
  const { jobs, runs, live, needsYou } = useBotLive({ id: botId, sessionId: botSessionId });
  const [openWorkerId, openWorker] = useSessionBeside(botSessionId);

  const total = jobs.length + runs.length;
  const summary =
    needsYou > 0
      ? `${needsYou} ${needsYou === 1 ? "needs" : "need"} you`
      : live > 0
        ? `${live} live`
        : total > 0
          ? `${total} recent`
          : "None";
  return (
    <InspectorSection id="bot-jobs" summary={summary}>
      {jobs.length === 0 && runs.length === 0 ? (
        <p className="py-1 text-xs text-muted-foreground">No jobs right now.</p>
      ) : (
        <ul className="-mx-1.5 flex max-h-64 flex-col overflow-y-auto">
          {runs.map((run) => (
            <BotRunItem key={run.sessionId} run={run} />
          ))}
          {jobs.map((job) => {
            const look = botJobLook(job);
            const detail = jobDetail(job);
            return (
              <li
                key={job.id}
                className={cn(
                  "group/row flex items-start gap-1 rounded-md px-1.5 py-1 transition-colors",
                  job.sessionId && job.sessionId === openWorkerId ? "bg-accent" : "hover:bg-hover"
                )}
              >
                <button
                  type="button"
                  disabled={!job.sessionId}
                  onClick={() => job.sessionId && openWorker(job.sessionId)}
                  className="flex min-w-0 flex-1 flex-col text-left text-xs"
                >
                  <span className="truncate">{job.title || "Job"}</span>
                  <span className="flex min-w-0 items-baseline gap-1.5 text-meta">
                    <span
                      className={cn("shrink-0", !look.color && "text-muted-foreground")}
                      style={look.color ? { color: inkOf(look.color) } : undefined}
                    >
                      {look.label}
                    </span>
                    {detail ? (
                      <span className="truncate text-muted-foreground" title={stripInlineMarkdown(detail)}>
                        <InlineMarkdown text={detail} />
                      </span>
                    ) : null}
                  </span>
                </button>
                {isLiveJob(job) ? (
                  <button
                    type="button"
                    aria-label="Cancel job"
                    title="Cancel job"
                    className={rowIconButton}
                    onClick={() => void botActions.cancelJob(job)}
                  >
                    <CircleStop className="size-3" />
                  </button>
                ) : (
                  <button
                    type="button"
                    aria-label="Archive job"
                    title="Archive job"
                    className={rowIconButton}
                    onClick={() => void botActions.archiveJob(job)}
                  >
                    <Archive className="size-3" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ArchivedBotJobs botId={botId} onRestored={openWorker} />
    </InspectorSection>
  );
}
