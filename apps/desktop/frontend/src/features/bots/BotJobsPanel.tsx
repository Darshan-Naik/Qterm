import { useEffect, useMemo, useState } from "react";
import { ChevronRight, CircleStop, ExternalLink, X } from "lucide-react";
import { toast } from "sonner";
import { CancelBotJob, ClearBotJob, StopAllBotJobs } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { Button } from "@/components/ui/button";
import { confirm } from "@/lib/confirm";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { invalidateBots, useBotJobs } from "@/queries";
import { useUI } from "@/store/ui";

export type BotJobData = {
  id: string;
  botId: string;
  projectId?: string;
  title: string;
  status: string;
  sessionId?: string;
  question?: string;
  createdAt?: string;
  startedAt?: number;
  endedAt?: number;
};

export const LIVE_STATUSES = new Set(["queued", "running", "needs-you"]);

export const STATUS_LOOK: Record<string, { label: string; color?: string; order: number }> = {
  "needs-you": { label: "Needs you", color: "var(--color-status-waiting)", order: 0 },
  running: { label: "Running", color: "var(--color-status-running)", order: 1 },
  queued: { label: "Queued", order: 2 },
  done: { label: "Done", color: "var(--color-status-done)", order: 3 },
  failed: { label: "Failed", color: "var(--destructive)", order: 4 },
  cancelled: { label: "Cancelled", order: 5 },
};

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

function jobTimeMs(job: BotJobData): number {
  if (job.endedAt && job.endedAt > 0) return job.endedAt;
  if (job.startedAt && job.startedAt > 0) return job.startedAt;
  if (job.createdAt) {
    const ms = Date.parse(job.createdAt);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

/**
 * Collapsible job strip docked above a bot's composer when the bot has active
 * or recent jobs: running/needs-you counts, Stop all, and per-job Open /
 * Cancel / Clear. Open shows the worker beside the chat when the host can.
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
  const { data: jobsData } = useBotJobs();
  const projects = useUI((s) => s.projects);

  useEffect(() => {
    const off = EventsOn("bots:changed", () => invalidateBots());
    return () => off?.();
  }, []);

  const jobs = useMemo(() => {
    const all = Array.isArray(jobsData) ? (jobsData as BotJobData[]) : [];
    return all
      .filter((j) => j.botId === botId)
      .sort((a, b) => {
        const oa = STATUS_LOOK[a.status]?.order ?? 9;
        const ob = STATUS_LOOK[b.status]?.order ?? 9;
        if (oa !== ob) return oa - ob;
        return jobTimeMs(b) - jobTimeMs(a);
      });
  }, [jobsData, botId]);

  const liveJobs = useMemo(() => jobs.filter((j) => LIVE_STATUSES.has(j.status)), [jobs]);
  const runningCount = useMemo(
    () => liveJobs.filter((j) => j.status === "running" || j.status === "queued").length,
    [liveJobs]
  );
  const needsYouCount = useMemo(
    () => liveJobs.filter((j) => j.status === "needs-you").length,
    [liveJobs]
  );

  const [open, setOpen] = useState(() => liveJobs.length > 0);
  const [userToggled, setUserToggled] = useState(false);

  // Auto-expand when live work starts unless the user manually collapsed it.
  useEffect(() => {
    if (!userToggled && liveJobs.length > 0) setOpen(true);
  }, [liveJobs.length, userToggled]);

  // Reset manual toggle when switching bots.
  useEffect(() => {
    setUserToggled(false);
    setOpen(liveJobs.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botId]);

  if (jobs.length === 0) return null;

  const stopAll = async () => {
    const ok = await confirm({
      title: `Stop all jobs for “${botName}”?`,
      description: `${liveJobs.length} running ${liveJobs.length === 1 ? "job" : "jobs"} will be cancelled.`,
      confirmLabel: "Stop all",
      destructive: true,
    });
    if (!ok) return;
    try {
      await StopAllBotJobs(botId);
      invalidateBots();
    } catch (e) {
      reportErr("Could not stop jobs")(e);
    }
  };

  const cancelJob = async (job: BotJobData) => {
    const ok = await confirm({
      title: `Cancel “${job.title || "this job"}”?`,
      description: "The worker will stop.",
      confirmLabel: "Cancel job",
      destructive: true,
    });
    if (!ok) return;
    try {
      await CancelBotJob(job.id);
      invalidateBots();
    } catch (e) {
      reportErr("Could not cancel job")(e);
    }
  };

  const clearJob = (job: BotJobData) => {
    void ClearBotJob(job.id)
      .then(() => invalidateBots())
      .catch(reportErr("Could not clear job"));
  };

  return (
    <div className="mx-auto w-full max-w-5xl shrink-0 px-6 pt-1">
      <div className="rounded-lg border border-border/60 bg-muted/20">
      <div className="flex w-full items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => {
            setUserToggled(true);
            setOpen((v) => !v);
          }}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-[12px] text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronRight
            className={cn("size-3.5 shrink-0 transition-transform duration-150", open && "rotate-90")}
          />
          <span className="font-medium text-foreground">Jobs</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {runningCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--color-status-running)]/12 px-2 py-0.5 text-[11px] font-medium text-[color:var(--color-status-running)]">
                <span className="size-1.5 animate-pulse rounded-full bg-[color:var(--color-status-running)]" />
                {runningCount} running
              </span>
            ) : null}
            {needsYouCount > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[color:var(--color-status-waiting)]/15 px-2 py-0.5 text-[11px] font-medium text-[color:var(--color-status-waiting)]">
                <span className="size-1.5 rounded-full bg-[color:var(--color-status-waiting)]" />
                {needsYouCount} needs you
              </span>
            ) : null}
            {liveJobs.length === 0 ? (
              <span className="text-[11px] text-muted-foreground">
                {jobs.length === 1 ? "1 recent" : `${jobs.length} recent`}
              </span>
            ) : null}
          </div>
        </button>

        {liveJobs.length > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 gap-1 px-2 text-[11px] text-muted-foreground hover:text-destructive"
            onClick={() => void stopAll()}
          >
            <CircleStop className="size-3" />
            Stop all
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="max-h-44 w-full overflow-y-auto px-2 pb-2">
          <div className="divide-y divide-border/40 overflow-hidden rounded-md border border-border/50 bg-background/70">
            {jobs.map((job) => {
              const live = LIVE_STATUSES.has(job.status);
              const look = STATUS_LOOK[job.status] ?? { label: job.status, order: 9 };
              const project =
                job.projectId && !isUnbound(job.projectId)
                  ? projects.find((p) => p.id === job.projectId)
                  : undefined;

              return (
                <div
                  key={job.id}
                  className="flex items-center gap-2 px-2.5 py-1.5 text-[12px]"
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
                        <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-muted-foreground">
                          <span
                            aria-hidden
                            className="size-1.5 rounded-full"
                            style={{ backgroundColor: projectAccent(project.color) }}
                          />
                          {project.name}
                        </span>
                      ) : null}
                      <span
                        className="shrink-0 text-[10.5px] text-muted-foreground"
                        style={
                          job.status === "needs-you" || job.status === "failed"
                            ? { color: look.color }
                            : undefined
                        }
                      >
                        {look.label}
                      </span>
                    </div>
                    {job.status === "needs-you" && job.question ? (
                      <p className="truncate text-[11px] text-muted-foreground">{job.question}</p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {job.sessionId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 gap-1 px-2 text-[11px]"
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
                    {live ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 px-2 text-[11px] text-muted-foreground hover:text-destructive"
                        onClick={() => void cancelJob(job)}
                      >
                        Cancel
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                        onClick={() => clearJob(job)}
                      >
                        <X className="size-3" />
                        Clear
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
      </div>
    </div>
  );
}
