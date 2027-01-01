import { useMemo } from "react";
import { Check, Clock, Pause, Play, Plus } from "lucide-react";
import { scheduleActions, openScheduleDetail, type Schedule } from "@/features/schedules";
import { openSessionSchedule } from "@/features/schedules/SchedulesHost";
import { formatNextRun, timingLabel } from "@/features/schedules/format";
import { isOver } from "@/features/schedules/scheduleRows";
import { botSchedulesOf } from "@/features/bots";
import { cn } from "@/lib/utils";
import { useSchedules } from "@/queries";
import { InspectorSection } from "./InspectorSection";
import { rowIconButton } from "./styles";

/** Schedules whose runs arrive in this bot's own chat. */
export function BotSchedulesSection({ sessionId }: { sessionId: string }) {
  const { data } = useSchedules();
  const schedules = useMemo(
    () => botSchedulesOf((data as Schedule[] | undefined) ?? [], sessionId),
    [data, sessionId]
  );

  const on = schedules.filter((a) => a.enabled).length;
  const summary = on > 0 ? `${on} active` : schedules.length > 0 ? "None active" : "None";
  return (
    <InspectorSection id="bot-schedules" summary={summary}>
      {schedules.length === 0 ? (
        <p className="py-1 text-xs text-muted-foreground">Nothing scheduled.</p>
      ) : (
        <ul className="flex flex-col">
          {schedules.map((a) => {
            const over = isOver(a);
            const Icon = a.enabled ? Clock : over ? Check : Pause;
            return (
              <li
                key={a.id}
                className="group/row -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-hover"
              >
                <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <button
                  type="button"
                  className={cn("flex min-w-0 flex-1 flex-col text-left text-xs", !a.enabled && "opacity-65")}
                  onClick={() => openScheduleDetail(a)}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate">{a.name}</span>
                    {a.runsWith?.permissionMode === "full-access" ? (
                      <span className="shrink-0 text-micro font-medium text-status-error">Full access</span>
                    ) : null}
                  </span>
                  <span className="truncate text-meta text-muted-foreground">
                    {timingLabel(a.timing)}
                    {` · ${a.enabled ? formatNextRun(a.nextRunAt) : over ? "done" : "paused"}`}
                  </span>
                </button>
                {over ? null : (
                  <button
                    type="button"
                    aria-label={a.enabled ? "Pause schedule" : "Resume schedule"}
                    title={a.enabled ? "Pause" : "Resume"}
                    className={rowIconButton}
                    onClick={() => void scheduleActions.togglePaused(a)}
                  >
                    {a.enabled ? <Pause className="size-3" /> : <Play className="size-3" />}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className="-mx-1.5 mt-1 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-meta text-foreground/80 hover:bg-hover hover:text-foreground"
        onClick={() => openSessionSchedule({ sessionId, fresh: true })}
      >
        <Plus className="size-3" /> Add schedule
      </button>
    </InspectorSection>
  );
}
