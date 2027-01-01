import { CalendarClock } from "lucide-react";
import { formatNextRun, formatRunTimestamp, timingLabel } from "@/features/schedules/format";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import type { SessionInfo } from "@/store/ui";
import { useUI } from "@/store/ui";
import { isScheduleRun } from "./scheduleSessions";
import { useSessionSchedule } from "./SessionLocks";
import { useSidebarNow } from "./SidebarFilter";
import { formatAge } from "./sidebarStatus";

/**
 * The end of a session's row: when it carries on after a usage limit, when its
 * schedule next runs, else when it was last active. A component of its own, so
 * the clock redraws this and not the row.
 */
export function SessionRowTail({ session, hideOnHover }: { session: SessionInfo; hideOnHover: boolean }) {
  const now = useSidebarNow();
  const activityAt = useUI((s) => s.sessionActivityAt[session.id] || 0);
  const running = useSessionSchedule(session.id);
  // One listed under its schedule leaves the next run to that row.
  const schedule = isScheduleRun(session) ? undefined : running;
  const look = cn(
    "min-w-5 shrink-0 text-right text-meta font-normal tabular-nums text-muted-foreground/70 transition-opacity",
    hideOnHover && "group-hover/row:opacity-0"
  );

  const nextRun = session.limitResume
    ? {
        at: session.limitResume.at,
        title: `Usage limit reached · continues ${formatTime(session.limitResume.at, now)}`,
      }
    : schedule?.enabled
      ? {
          at: schedule.nextRunAt,
          title: `${schedule.name} · ${timingLabel(schedule.timing)} · next ${formatRunTimestamp(schedule.nextRunAt, now)}`,
        }
      : null;
  if (nextRun) {
    return (
      <span className={cn(look, "flex items-center gap-1")} title={nextRun.title}>
        <CalendarClock className="size-3 shrink-0" aria-hidden />
        {formatNextRun(nextRun.at, now)}
      </span>
    );
  }
  const at = activityAt || Date.parse(session.createdAt ?? "") || 0;
  const age = formatAge(at, now);
  return age ? (
    <span className={look} title={`Last active ${formatTime(at, now)}`}>
      {age}
    </span>
  ) : null;
}
