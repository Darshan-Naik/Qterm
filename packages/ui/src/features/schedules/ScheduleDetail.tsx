import { useMemo, useState } from "react";
import { Archive, ArchiveRestore, Copy, ExternalLink, Loader2, Pause, Pencil, Play, ShieldOff, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { MODE_LOOKS } from "@/features/chat/composer/modeLooks";
import { formatLastRun, formatNextRun, formatRunTimestamp, runStatusLabel, timingLabel } from "./format";
import { scheduleActions } from "./scheduleActions";
import { ScheduleRuns } from "./ScheduleRuns";
import { ScheduleSectionLabel } from "./ScheduleSectionLabel";
import { ScheduleSetupCard } from "./ScheduleSetupCard";
import { editSchedule } from "./SchedulesHost";
import { ScheduleStat } from "./ScheduleStat";
import { SchedulePrompt } from "./SchedulePrompt";
import { ScheduleStateBadge, stateLabel } from "./ScheduleStateBadge";
import { countRuns } from "./runHistory";
import { isOver, scheduleState } from "./scheduleRows";
import type { Schedule } from "./types";

type ScheduleDetailProps = {
  schedule: Schedule;
  projectName: string;
  projectColor?: string;
  now: number;
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
  /** Opens the session shown beside the page in a tab, for where there is no room beside it. */
  onOpenSession?: () => void;
};

const copyPrompt = (text: string) =>
  void navigator.clipboard.writeText(text).then(
    () => toast.success("Prompt copied"),
    () => toast.error("Could not copy")
  );

/** One schedule in full: what it is doing now, how it is set up, and how its runs have gone. */
export function ScheduleDetail({
  schedule,
  projectName,
  projectColor,
  now,
  selectedSessionId,
  onSelectSession,
  onOpenSession,
}: ScheduleDetailProps) {
  const [starting, setStarting] = useState(false);
  const runs = useMemo(() => schedule.runs || [], [schedule.runs]);
  const latest = runs[0];
  const archived = !!schedule.archivedAt;
  const live = scheduleState(schedule, now);
  const inRun = live === "running" || live === "waiting";
  const state = archived && !inRun ? "archived" : live;
  const over = isOver(schedule, now);
  const { started, finished, problems } = useMemo(() => countRuns(runs), [runs]);
  const total = Math.max(schedule.runCount || 0, runs.length);

  const runNow = async () => {
    setStarting(true);
    await scheduleActions.runNow(schedule);
    setStarting(false);
  };

  return (
    <div className="@container min-h-0 min-w-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-7 px-6 pb-10 pt-6">
        <header className="flex flex-col gap-4">
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h2 className="min-w-0 truncate text-lg font-semibold leading-tight" title={schedule.name}>
                {schedule.name}
              </h2>
              <ScheduleStateBadge state={state} />
              {schedule.runsWith?.permissionMode === "full-access" ? (
                <span
                  title={MODE_LOOKS["full-access"].hint}
                  className="flex shrink-0 items-center gap-1 rounded-full border border-status-error/35 bg-status-error/10 px-2 py-0.5 text-meta font-medium text-status-error"
                >
                  <ShieldOff className="size-3 shrink-0" />
                  Full access
                </span>
              ) : null}
            </div>
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <span
                aria-hidden
                className="size-2 shrink-0 rounded-[3px] bg-muted-foreground/40"
                style={projectColor ? { backgroundColor: projectColor } : undefined}
              />
              <span className="min-w-0 shrink-0 truncate">{projectName}</span>
              <span aria-hidden>·</span>
              <span className="min-w-0 truncate" title={schedule.timing.kind === "cron" ? schedule.timing.expr : undefined}>
                {timingLabel(schedule.timing, now)}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {inRun ? (
              <Button size="sm" variant="secondary" onClick={() => void scheduleActions.stop(schedule)}>
                <Square className="size-3 fill-current" /> Stop run
              </Button>
            ) : (
              <Button size="sm" disabled={archived || starting} onClick={() => void runNow()}>
                {starting ? <Loader2 className="size-3.5 animate-spin" /> : <Play className="size-3.5" />} Run now
              </Button>
            )}
            {onOpenSession ? (
              <Button size="sm" variant="secondary" className="@4xl/schedule:hidden" onClick={onOpenSession}>
                <ExternalLink /> Open session
              </Button>
            ) : null}
            {!archived && !over ? (
              <Button size="sm" variant="secondary" onClick={() => void scheduleActions.togglePaused(schedule)}>
                {schedule.enabled ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                {schedule.enabled ? "Pause" : "Resume"}
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" onClick={() => editSchedule(schedule)}>
              <Pencil className="size-3.5" /> Edit
            </Button>
            <span className="flex-1" />
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground"
              onClick={() => void (archived ? scheduleActions.restore(schedule) : scheduleActions.archive(schedule))}
            >
              {archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
              {archived ? "Restore" : "Archive"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive"
              onClick={() => void scheduleActions.remove(schedule)}
            >
              <Trash2 className="size-3.5" /> Delete
            </Button>
          </div>
        </header>

        {/* One card ruled into cells: the gaps are the rules. */}
        <div className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/60 bg-border/60 @2xl:grid-cols-4">
          <ScheduleStat
            label="Next run"
            value={schedule.enabled ? formatNextRun(schedule.nextRunAt, now) : "-"}
            hint={schedule.enabled ? formatRunTimestamp(schedule.nextRunAt, now) : stateLabel(state)}
          />
          <ScheduleStat
            label="Last run"
            value={schedule.lastRunAt ? formatLastRun(schedule.lastRunAt, now) : "-"}
            hint={
              latest
                ? [runStatusLabel(latest.status), formatRunTimestamp(schedule.lastRunAt ?? 0, now)].filter(Boolean).join(" · ")
                : "It hasn't run yet"
            }
            tone={latest?.status === "failed" ? "text-destructive" : undefined}
          />
          <ScheduleStat
            label="Total runs"
            value={total}
            hint={total > runs.length ? `Last ${runs.length} kept` : undefined}
          />
          <ScheduleStat
            label="Finished"
            value={started === 0 ? "-" : `${finished} of ${started}`}
            hint={
              started === 0
                ? undefined
                : problems > 0
                  ? `${problems} ${problems === 1 ? "needs" : "need"} a look`
                  : "No problems"
            }
            tone={started > 0 && finished < started ? "text-status-waiting" : undefined}
          />
        </div>

        <div className="grid grid-cols-1 gap-x-5 gap-y-7 @2xl:grid-cols-[minmax(0,1fr)_17.5rem]">
          <section className="flex min-w-0 flex-col gap-2">
            <div className="flex h-5 items-center justify-between px-1">
              <ScheduleSectionLabel>Prompt</ScheduleSectionLabel>
              <button
                type="button"
                onClick={() => copyPrompt(schedule.prompt)}
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-meta text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
              >
                <Copy className="size-3" /> Copy
              </button>
            </div>
            {/* By schedule, so one opened in full doesn't open the next. */}
            <SchedulePrompt key={schedule.id} text={schedule.prompt} />
          </section>
          <section className="flex min-w-0 flex-col gap-2">
            <div className="flex h-5 items-center px-1">
              <ScheduleSectionLabel>Setup</ScheduleSectionLabel>
            </div>
            <ScheduleSetupCard schedule={schedule} now={now} />
          </section>
        </div>

        {/* By schedule: a filter left on would show the next one as empty. */}
        <ScheduleRuns
          key={schedule.id}
          runs={runs}
          problems={problems}
          now={now}
          empty={schedule.enabled ? `First run ${formatNextRun(schedule.nextRunAt, now).toLowerCase()}` : "First run on hold"}
          selectedSessionId={selectedSessionId}
          onSelect={onSelectSession}
        />
      </div>
    </div>
  );
}
