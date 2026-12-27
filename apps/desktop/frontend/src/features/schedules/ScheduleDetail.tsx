import { useEffect, useMemo, useState } from "react";
import { Archive, Copy, Pause, Pencil, Play, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  CancelScheduleRun,
  DeleteSchedule,
  RunScheduleNow,
  SetScheduleArchived,
  SetScheduleEnabled,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import { scheduleTabId } from "@/lib/workspaceTabs";
import { confirm } from "@/lib/confirm";
import { PromptText } from "@/features/prompt";
import { cn } from "@/lib/utils";
import { invalidateSchedules } from "@/queries";
import { ScheduleEditorDialog } from "./ScheduleEditorDialog";
import { ScheduleRunRow } from "./ScheduleRunRow";
import { ScheduleStat } from "./ScheduleStat";
import { isOver } from "./scheduleRows";
import { formatNextRun, formatRunTimestamp, isScheduleRunning, runStatusLabel, timingLabel } from "./format";
import type { Schedule, ScheduleRun } from "./types";

type RunFilter = "all" | "problems";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

/** A run that didn't simply finish: what "Needs a look" narrows to. */
const isProblem = (run: ScheduleRun) => run.status !== "completed" && run.status !== "running";
const isStarted = (run: ScheduleRun) => run.status !== "skipped-busy" && run.status !== "missed";

const SESSION_MODE: Record<string, string> = {
  same: "One session, continued",
  fresh: "A new session each run",
};
const NOTIFY: Record<string, string> = {
  always: "After every run",
  "on-alert": "When the agent raises something",
  never: "Never",
};

function SectionLabel({ children }: { children: string }) {
  return (
    <div className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </div>
  );
}

/** One schedule in full: controls, stats, prompt, setup and every run kept. */
export function ScheduleDetail({
  schedule,
  projectName,
  projectColor,
  agentName,
  now,
  selectedSessionId,
  onSelectSession,
}: {
  schedule: Schedule;
  projectName: string;
  projectColor?: string;
  agentName: string;
  now: number;
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
}) {
  const [filter, setFilter] = useState<RunFilter>("all");
  const [editing, setEditing] = useState(false);
  const runs = schedule.runs || [];
  const latest = runs[0];
  const running = isScheduleRunning(schedule);
  const over = isOver(schedule, now);

  // A filter left on "Needs a look" would show the next schedule as empty.
  useEffect(() => setFilter("all"), [schedule.id]);

  const { started, finished, problems } = useMemo(() => {
    const s = runs.filter(isStarted);
    return {
      started: s.length,
      finished: s.filter((r) => r.status === "completed").length,
      problems: runs.filter(isProblem).length,
    };
  }, [runs]);
  const total = Math.max(schedule.runCount || 0, runs.length);
  const shown = filter === "all" ? runs : runs.filter(isProblem);

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete "${schedule.name}"?`,
      description: "The schedule and its run history will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    void DeleteSchedule(schedule.id)
      .then(() => {
        void closeWorkspaceTab(scheduleTabId(schedule.id));
        invalidateSchedules();
      })
      .catch(fail("Could not delete schedule"));
  };

  const stops =
    schedule.timing.kind === "once"
      ? "After its run"
      : schedule.expiresAt
        ? formatRunTimestamp(schedule.expiresAt, now)
        : "Never";
  const setup: [string, string][] = [
    ["Runs in", SESSION_MODE[schedule.sessionMode] || schedule.sessionMode],
    ["Agent", agentName],
    ["Model", schedule.chat?.model || "Default"],
    ["Effort", schedule.chat?.effort || "Default"],
    ["Mode", schedule.chat?.permissionMode || "Session default"],
    ["Notifies", NOTIFY[schedule.notify] || schedule.notify],
    ["Stops", stops],
    ["Created", formatRunTimestamp(schedule.createdAt, now)],
  ];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-3 px-7 pb-4 pt-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="min-w-0 truncate text-[16px] font-semibold leading-tight">
            {schedule.name}
          </span>
          <span
            className={cn(
              "shrink-0 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10.5px] font-medium",
              running ? "text-sky-500" : schedule.enabled ? "text-emerald-500" : "text-muted-foreground"
            )}
          >
            {running ? "Running" : schedule.archivedAt ? "Archived" : schedule.enabled ? "Active" : over ? "Done" : "Paused"}
          </span>
          {schedule.createdBy === "agent" ? (
            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
              set up by the agent
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-[3px]"
            style={{ backgroundColor: projectColor || "currentColor", opacity: projectColor ? 1 : 0.4 }}
          />
          <span className="min-w-0 truncate">{projectName}</span>
          <span aria-hidden>·</span>
          <span className="shrink-0">{timingLabel(schedule.timing, now)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {running ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void CancelScheduleRun(schedule.id)
                  .then(() => invalidateSchedules())
                  .catch(fail("Could not stop run"))
              }
            >
              <Square className="size-3 fill-current" /> Stop run
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={!!schedule.archivedAt}
              onClick={() =>
                void RunScheduleNow(schedule.id)
                  .then(() => invalidateSchedules())
                  .catch(fail("Run failed"))
              }
            >
              <Play className="size-3.5" /> Run now
            </Button>
          )}
          {!schedule.archivedAt && !over ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void SetScheduleEnabled(schedule.id, !schedule.enabled)
                  .then(() => invalidateSchedules())
                  .catch(fail("Failed"))
              }
            >
              {schedule.enabled ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {schedule.enabled ? "Pause" : "Resume"}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> Edit
          </Button>
          <span className="flex-1" />
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() =>
              void SetScheduleArchived(schedule.id, !schedule.archivedAt)
                .then(() => invalidateSchedules())
                .catch(fail("Failed"))
            }
          >
            <Archive className="size-3.5" /> {schedule.archivedAt ? "Restore" : "Archive"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => void onDelete()}
          >
            <Trash2 className="size-3.5" /> Delete
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-7 pb-8">
        <div className="grid grid-cols-4 gap-5 border-y border-border/40 py-4">
          <ScheduleStat
            label="Next run"
            value={schedule.enabled ? formatNextRun(schedule.nextRunAt, now) : over ? "None" : "Off"}
            hint={schedule.enabled ? formatRunTimestamp(schedule.nextRunAt, now) : undefined}
          />
          <ScheduleStat
            label="Last run"
            value={schedule.lastRunAt ? formatRunTimestamp(schedule.lastRunAt, now) : "None"}
            hint={latest ? runStatusLabel(latest.status) : "Not run yet"}
            tone={latest?.status === "failed" ? "text-destructive" : undefined}
          />
          <ScheduleStat
            label="Total runs"
            value={total}
            hint={total > runs.length ? `last ${runs.length} kept` : undefined}
          />
          <ScheduleStat
            label="Finished"
            value={started === 0 ? "None" : `${finished} of ${started}`}
            hint={started === 0 ? undefined : problems > 0 ? `${problems} need a look` : "no problems"}
            tone={started > 0 && finished < started ? "text-amber-500" : undefined}
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center">
            <SectionLabel>Prompt</SectionLabel>
            <span className="flex-1" />
            <button
              type="button"
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              onClick={() =>
                void navigator.clipboard
                  .writeText(schedule.prompt)
                  .then(() => toast.success("Prompt copied"))
                  .catch(() => toast.error("Could not copy"))
              }
            >
              <Copy className="size-3" /> Copy
            </button>
          </div>
          <p className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/30 px-3.5 py-3 text-[12px] leading-relaxed text-foreground/90">
            <PromptText text={schedule.prompt} />
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <SectionLabel>Setup</SectionLabel>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-2">
            {setup.map(([label, value]) => (
              <div key={label} className="flex min-w-0 items-baseline gap-2 text-[11.5px]">
                <dt className="w-[64px] shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 truncate text-foreground/90" title={value}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <SectionLabel>Runs</SectionLabel>
            <span className="text-[10.5px] tabular-nums text-muted-foreground/70">{runs.length}</span>
            <span className="flex-1" />
            {problems > 0 ? (
              <div className="flex items-center rounded-md bg-muted/40 p-0.5 text-[10.5px]">
                {(["all", "problems"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className={cn(
                      "rounded-[5px] px-2 py-0.5 transition-colors",
                      filter === f
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {f === "all" ? "All" : `Needs a look · ${problems}`}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <p className="py-3 text-[11.5px] text-muted-foreground">Not run yet.</p>
          ) : (
            <div className="flex flex-col">
              {shown.map((run) => (
                <ScheduleRunRow
                  key={run.id}
                  run={run}
                  now={now}
                  selected={!!run.sessionId && run.sessionId === selectedSessionId}
                  onSelect={onSelectSession}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <ScheduleEditorDialog
        open={editing}
        projectId={schedule.projectId}
        editing={schedule}
        onClose={() => setEditing(false)}
        onSaved={() => {
          invalidateSchedules();
          setEditing(false);
        }}
      />
    </div>
  );
}
