import type { ReactNode } from "react";
import { Archive, CalendarClock, Check, CircleStop, Clock, Loader2, Pause, Pencil, Play, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { useSidebarNow } from "@/features/sidebar/SidebarFilter";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { scheduleTabId } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";
import { scheduleActions } from "./scheduleActions";
import { isOver, scheduleHint, scheduleState, type ScheduleState } from "./scheduleRows";
import { editSchedule } from "./SchedulesHost";
import { formatRunTimestamp, timingLabel } from "./format";
import { openScheduleDetail } from "./openScheduleDetail";
import type { Schedule } from "./types";

const ICONS: Record<ScheduleState, typeof Clock> = {
  running: Loader2,
  waiting: Clock,
  scheduled: Clock,
  paused: Pause,
  done: Check,
  expired: Pause,
};

/** One schedule in the sidebar, under its project or the bot it runs in. */
export function ScheduleRow({
  schedule,
  color,
  className,
  children,
}: {
  schedule: Schedule;
  /** Its project's colour, or its bot's. */
  color?: string;
  className?: string;
  /** Under the name: its project, in a list that spans several. */
  children?: ReactNode;
}) {
  const now = useSidebarNow();
  const active = useUI((s) => s.focusedSessionId === scheduleTabId(schedule.id));
  const state = scheduleState(schedule, now);
  const inRun = state === "running" || state === "waiting";
  const Icon = ICONS[state];
  const open = () => openScheduleDetail(schedule);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="group/auto relative min-w-0" {...vtKey(`schedule-${schedule.id}`)}>
          <button
            type="button"
            data-nav-row=""
            onClick={open}
            title={[
              schedule.name,
              timingLabel(schedule.timing, now),
              schedule.runsWith?.permissionMode === "full-access" ? "Full access" : "",
              schedule.enabled ? `next ${formatRunTimestamp(schedule.nextRunAt, now)}` : state,
            ]
              .filter(Boolean)
              .join(" · ")}
            className={cn(
              "flex min-h-7 w-full min-w-0 items-center gap-2 rounded-md px-3 py-1 text-left text-xs transition-colors",
              "outline-none focus-ring-inset",
              active
                ? "bg-primary/10 font-medium text-foreground"
                : state === "waiting"
                  ? "text-status-waiting hover:bg-hover"
                  : "text-foreground/75 hover:bg-hover hover:text-foreground",
              (state === "paused" || state === "done" || state === "expired") && !active && "opacity-65",
              className
            )}
          >
            <Icon
              aria-hidden
              className={cn("size-3 shrink-0 text-muted-foreground", state === "running" && "animate-spin")}
              style={{ color: state === "running" ? "var(--color-status-running)" : color }}
            />
            <span className="flex min-w-0 flex-1 flex-col leading-tight">
              <span className="truncate">{schedule.name}</span>
              {children}
            </span>
            <span className="shrink-0 text-micro tabular-nums text-muted-foreground transition-opacity delay-150 duration-200 group-focus-within/auto:opacity-0 group-hover/auto:opacity-0 pointer-coarse:opacity-0">
              {scheduleHint(schedule, now)}
            </span>
          </button>
          <WithTooltip label="Archive">
            <button
              type="button"
              tabIndex={-1}
              aria-label="Archive schedule"
              onClick={() => void scheduleActions.archive(schedule)}
              className="pointer-events-none absolute right-3 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity delay-150 duration-200 hover:text-foreground group-focus-within/auto:pointer-events-auto group-focus-within/auto:opacity-100 group-hover/auto:pointer-events-auto group-hover/auto:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100"
            >
              <Archive className="size-3" />
            </button>
          </WithTooltip>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={open}>
          <CalendarClock className="size-3.5 opacity-70" />
          Open
        </ContextMenuItem>
        {inRun ? (
          <ContextMenuItem onClick={() => void scheduleActions.stop(schedule)}>
            <CircleStop className="size-3.5 opacity-70" />
            Stop run
          </ContextMenuItem>
        ) : (
          <ContextMenuItem onClick={() => void scheduleActions.runNow(schedule)}>
            <Play className="size-3.5 opacity-70" />
            Run now
          </ContextMenuItem>
        )}
        {isOver(schedule, now) ? null : (
          <ContextMenuItem onClick={() => void scheduleActions.togglePaused(schedule)}>
            {schedule.enabled ? <Pause className="size-3.5 opacity-70" /> : <Play className="size-3.5 opacity-70" />}
            {schedule.enabled ? "Pause" : "Resume"}
          </ContextMenuItem>
        )}
        <ContextMenuItem onClick={() => editSchedule(schedule)}>
          <Pencil className="size-3.5 opacity-70" />
          Edit
        </ContextMenuItem>
        <ContextMenuItem onClick={() => void scheduleActions.archive(schedule)}>
          <Archive className="size-3.5 opacity-70" />
          Archive
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          tone="danger"
          onClick={() => void scheduleActions.remove(schedule)}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
