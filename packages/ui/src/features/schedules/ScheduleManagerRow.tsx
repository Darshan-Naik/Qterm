import type { ComponentType } from "react";
import { Archive, ArrowUpRight, Pause, Play, ShieldOff, Square, Trash2 } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { IconButton } from "@/components/ui/icon-button";
import { botOfSchedule } from "@/features/bots/schedules";
import { MODE_LOOKS } from "@/features/chat/composer/modeLooks";
import { unarchiveSession } from "@/lib/sessionArchive";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useBots } from "@/queries";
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
  const { data: bots } = useBots();
  const project = useUI((s) => s.projects.find((p) => p.id === schedule.projectId));
  const sessions = useUI((s) => s.sessions);
  const archivedSessions = useUI((s) => s.archivedSessions);
  const bot = botOfSchedule(bots ?? [], schedule);
  const lastRun = schedule.runs?.[0];
  const running = isScheduleRunning(schedule);
  const sessionId = schedule.sessionId || lastRun?.sessionId;
  const openSession = () => {
    if (!sessionId) return;
    if (sessions.some((s) => s.id === sessionId)) {
      void focusSession(sessionId);
    } else if (archivedSessions.some((s) => s.id === sessionId)) {
      void unarchiveSession(sessionId);
    }
    onLeave();
  };
  const owner = bot
    ? { name: bot.name, color: bot.color }
    : project
      ? { name: project.name, color: project.color, isProject: true }
      : isUnbound(schedule.projectId)
        ? { name: "Home", color: undefined }
        : null;

  const actions: RowAction[] = [
    ...(sessionId
      ? [{ label: "Open session", Icon: ArrowUpRight, run: openSession }]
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
          openScheduleDetail(schedule);
          onLeave();
        }}
      >
        <span className="flex items-center gap-2">
          <span className="truncate text-sm font-medium leading-snug">{schedule.name}</span>
          {schedule.runsWith?.permissionMode === "full-access" ? (
            <span
              title={MODE_LOOKS["full-access"].hint}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-status-error/10 px-1.5 py-px text-micro text-status-error"
            >
              <ShieldOff className="size-2.5 shrink-0" />
              Full access
            </span>
          ) : null}
          {lastRun?.status === "failed" ? (
            <span className="shrink-0 rounded bg-destructive/15 px-1.5 py-px text-micro text-destructive">Failed</span>
          ) : null}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-meta text-muted-foreground">
          {owner ? (
            <>
              {owner.isProject ? (
                <ProjectDot color={owner.color} />
              ) : (
                <span
                  aria-hidden
                  className="size-2 shrink-0 rounded-[3px] bg-muted-foreground/40"
                  style={owner.color ? { backgroundColor: owner.color } : undefined}
                />
              )}
              <span className="max-w-[40%] shrink-0 truncate">{owner.name}</span>
              <span>·</span>
            </>
          ) : null}
          <span className="truncate">{`${timingLabel(schedule.timing, now)} · ${scheduleHint(schedule, now)}`}</span>
        </span>
        {lastRun?.status === "failed" && lastRun.error ? (
          <span className="mt-0.5 block truncate text-meta text-destructive/90">{lastRun.error}</span>
        ) : null}
      </button>
      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
        {actions.map(({ label, Icon, run, danger }) => (
          <IconButton key={label} label={label} tone={danger ? "danger" : "default"} onClick={() => void run()}>
            <Icon />
          </IconButton>
        ))}
      </div>
    </li>
  );
}
