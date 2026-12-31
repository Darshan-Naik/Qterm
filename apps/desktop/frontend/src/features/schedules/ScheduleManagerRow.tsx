import type { ComponentType } from "react";
import { Archive, ArrowUpRight, Pause, Play, Square, Trash2 } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { isScheduleRunning, timingLabel } from "./format";
import { openScheduleDetail } from "./openScheduleDetail";
import { scheduleActions } from "./scheduleActions";
import { isOver, scheduleHint } from "./scheduleRows";
import type { Schedule } from "./types";

type RowAction = {
  label: string;
  Icon: ComponentType<{ className?: string }>;
  run: () => unknown;
  danger?: boolean;
};

type ScheduleManagerRowProps = {
  schedule: Schedule;
  now: number;
  /** Something of it was opened behind the dialog. */
  onLeave: () => void;
};

/** One schedule in the list of all of them: how it stands, and what can be done to it on hover. */
export function ScheduleManagerRow({ schedule, now, onLeave }: ScheduleManagerRowProps) {
  const project = useUI((s) => s.projects.find((p) => p.id === schedule.projectId));
  const lastRun = schedule.runs?.[0];
  const running = isScheduleRunning(schedule);
  const sessionId = schedule.sessionId || lastRun?.sessionId;

  const actions: RowAction[] = [
    ...(sessionId
      ? [{ label: "Open session", Icon: ArrowUpRight, run: () => (void focusSession(sessionId), onLeave()) }]
      : []),
    ...(isOver(schedule, now)
      ? []
      : [
          {
            label: schedule.enabled ? "Pause" : "Resume",
            Icon: schedule.enabled ? Pause : Play,
            run: () => scheduleActions.togglePaused(schedule),
          },
        ]),
    running
      ? { label: "Stop run", Icon: Square, run: () => scheduleActions.stop(schedule) }
      : { label: "Run now", Icon: Play, run: () => scheduleActions.runNow(schedule) },
    { label: "Archive", Icon: Archive, run: () => scheduleActions.archive(schedule) },
    { label: "Delete", Icon: Trash2, run: () => scheduleActions.remove(schedule), danger: true },
  ];

  return (
    <li
      className={cn(
        "group flex items-start gap-2 rounded-lg px-2.5 py-2 hover:bg-hover",
        !schedule.enabled && !running && "opacity-60"
      )}
    >
      <button
        type="button"
        className="min-w-0 flex-1 rounded-md text-left focus-ring"
        onClick={() => {
          openScheduleDetail(schedule.id, schedule.projectId);
          onLeave();
        }}
      >
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium leading-snug">{schedule.name}</span>
          {lastRun?.status === "failed" ? (
            <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-px text-micro text-destructive">Failed</span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground">
          {project ? (
            <>
              <ProjectDot color={project.color} />
              <span className="max-w-[40%] shrink-0 truncate">{project.name}</span>
              <span>·</span>
            </>
          ) : null}
          <span className="truncate">{`${timingLabel(schedule.timing, now)} · ${scheduleHint(schedule, now)}`}</span>
        </span>
        {lastRun?.status === "failed" && lastRun.error ? (
          <span className="mt-0.5 block truncate text-meta text-destructive/90">{lastRun.error}</span>
        ) : null}
      </button>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
        {actions.map(({ label, Icon, run, danger }) => (
          <WithTooltip key={label} label={label}>
            <Button
              size="icon"
              variant="ghost"
              aria-label={label}
              className={cn("size-6 text-muted-foreground", danger && "hover:text-destructive")}
              onClick={() => void run()}
            >
              <Icon className="size-3" />
            </Button>
          </WithTooltip>
        ))}
      </div>
    </li>
  );
}
