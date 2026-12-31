import { useState } from "react";
import { Archive, ChevronRight, CircleStop, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { stripInlineMarkdown } from "@/lib/inlineMarkdown";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { botActions } from "./botActions";
import { BotRunItem } from "./BotRunItem";
import { botJobLook, isLiveJob, jobDetail } from "./jobs";
import { useBotLive } from "./useBotLive";

/**
 * Job strip docked above a bot's composer when the bot has active or recent
 * jobs. Open while something needs the user, otherwise one line, until they
 * choose. Open shows the worker beside the chat when the host can.
 */
export function BotJobsPanel({
  botId,
  botName,
  onOpenWorker,
}: {
  botId: string;
  botName: string;
  onOpenWorker?: (sessionId: string) => void;
}) {
  const projects = useUI((s) => s.projects);

  const { jobs, runs, live, needsYou } = useBotLive({ id: botId });
  const running = Math.max(0, live - needsYou);
  // What the user chose, and for which bot: another bot's strip starts afresh.
  const [chosen, setChosen] = useState<{ botId: string; open: boolean } | null>(null);
  const open = chosen?.botId === botId ? chosen.open : needsYou > 0;
  const total = jobs.length + runs.length;

  if (total === 0) return null;

  return (
    <div className="mx-auto w-full max-w-5xl shrink-0 px-6 pt-1">
      <div className="rounded-lg border border-border/60 bg-muted/20">
      <div className="flex w-full items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setChosen({ botId, open: !open })}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronRight
            className={cn("size-3.5 shrink-0 transition-transform duration-150", open && "rotate-90")}
          />
          <span className="font-medium text-foreground">Jobs</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {running > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-status-running/12 px-2 py-0.5 text-meta font-medium text-status-running">
                <span className="size-1.5 animate-pulse rounded-full bg-status-running" />
                {running} running
              </span>
            ) : null}
            {needsYou > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-status-waiting/15 px-2 py-0.5 text-meta font-medium text-status-waiting">
                <span className="size-1.5 rounded-full bg-status-waiting" />
                {needsYou} {needsYou === 1 ? "needs you" : "need you"}
              </span>
            ) : null}
            {live === 0 ? (
              <span className="text-meta text-muted-foreground">
                {total === 1 ? "1 recent" : `${total} recent`}
              </span>
            ) : null}
          </div>
        </button>

        {live > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-2 text-meta text-muted-foreground hover:text-destructive"
            onClick={() => void botActions.stopAll({ id: botId, name: botName })}
          >
            <CircleStop className="size-3" />
            Stop all
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="max-h-44 w-full overflow-y-auto px-2 pb-2">
          {runs.length > 0 ? (
            <ul className="mb-1.5 flex flex-col gap-0.5 rounded-md border border-border/50 bg-background/70 p-1">
              {runs.map((run) => (
                <BotRunItem key={run.sessionId} run={run} />
              ))}
            </ul>
          ) : null}
          {jobs.length > 0 ? (
          <div className="divide-y divide-border/40 overflow-hidden rounded-md border border-border/50 bg-background/70">
            {jobs.map((job) => {
              const going = isLiveJob(job);
              const look = botJobLook(job);
              const detail = jobDetail(job);
              const project =
                job.projectId && !isUnbound(job.projectId)
                  ? projects.find((p) => p.id === job.projectId)
                  : undefined;

              return (
                <div
                  key={job.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 text-xs"
                >
                  <span
                    aria-hidden
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      !look.color && "bg-muted-foreground/50",
                      job.status === "running" && "animate-pulse"
                    )}
                    style={look.color ? { backgroundColor: look.color } : undefined}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-medium text-foreground/90">
                        {job.title || "Job"}
                      </span>
                      {project ? (
                        <span className="inline-flex shrink-0 items-center gap-1 text-meta text-muted-foreground">
                          <span
                            aria-hidden
                            className="size-1.5 rounded-full"
                            style={{ backgroundColor: projectAccent(project.color) }}
                          />
                          {project.name}
                        </span>
                      ) : null}
                      <span
                        className="shrink-0 text-meta text-muted-foreground"
                        style={
                          job.status === "needs-you" || job.status === "failed"
                            ? { color: look.color }
                            : undefined
                        }
                      >
                        {look.label}
                      </span>
                    </div>
                    {detail ? (
                      <p className="truncate text-meta text-muted-foreground" title={stripInlineMarkdown(detail)}>
                        <InlineMarkdown text={detail} />
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {job.sessionId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 gap-1 px-2 text-meta"
                        onClick={() =>
                          onOpenWorker
                            ? onOpenWorker(job.sessionId!)
                            : void focusSession(job.sessionId!, { mode: "preview" })
                        }
                      >
                        <ExternalLink className="size-3" />
                        Open
                      </Button>
                    ) : null}
                    {going ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-meta text-muted-foreground hover:text-destructive"
                        onClick={() => void botActions.cancelJob(job)}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 gap-1 px-1.5 text-meta text-muted-foreground hover:text-foreground"
                        onClick={() => void botActions.archiveJob(job)}
                      >
                        <Archive className="size-3" />
                        Archive
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          ) : null}
        </div>
      ) : null}
      </div>
    </div>
  );
}
