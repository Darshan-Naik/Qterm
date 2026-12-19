import { useMemo } from "react";
import { Clock, Pause, Play, Plus } from "lucide-react";
import { SetAutomationEnabled } from "../../../wailsjs/go/main/App";
import { openAutomationDetail, type Automation } from "@/features/automations";
import { openSessionSchedule } from "@/features/automations/AutomationsHost";
import { formatNextRun, scheduleLabel } from "@/features/automations/format";
import { cn } from "@/lib/utils";
import { invalidateAutomations, useAutomations } from "@/queries";

/** Automations whose runs arrive in this bot's own chat. */
export function BotSchedulesSection({ sessionId, projectId }: { sessionId: string; projectId: string }) {
  const { data } = useAutomations();
  const schedules = useMemo(
    () =>
      ((data as Automation[] | undefined) || []).filter(
        (a) => a.sessionId === sessionId && a.sessionMode === "same" && !a.archivedAt
      ),
    [data, sessionId]
  );

  return (
    <div className="flex flex-col">
      {schedules.length === 0 ? (
        <p className="py-1 text-[11.5px] text-muted-foreground">Nothing scheduled.</p>
      ) : (
        <ul className="flex flex-col">
          {schedules.map((a) => {
            const Icon = a.enabled ? Clock : Pause;
            return (
              <li
                key={a.id}
                className="group/row -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-1 hover:bg-sidebar-accent/50"
              >
                <Icon className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <button
                  type="button"
                  className={cn("flex min-w-0 flex-1 flex-col text-left text-[12px]", !a.enabled && "opacity-65")}
                  onClick={() => openAutomationDetail(a.id, a.projectId)}
                >
                  <span className="truncate">{a.name}</span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {scheduleLabel(a.schedule)}
                    {a.enabled ? ` · ${formatNextRun(a.nextRunAt)}` : " · paused"}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={a.enabled ? "Pause schedule" : "Resume schedule"}
                  title={a.enabled ? "Pause" : "Resume"}
                  className="inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-sidebar-accent hover:text-foreground focus-visible:opacity-100 group-hover/row:opacity-100"
                  onClick={() =>
                    void SetAutomationEnabled(a.id, !a.enabled).then(() => invalidateAutomations())
                  }
                >
                  {a.enabled ? <Pause className="size-3" /> : <Play className="size-3" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className="-mx-1.5 mt-1 inline-flex items-center gap-1 self-start rounded px-1.5 py-0.5 text-[11px] text-foreground/80 hover:bg-sidebar-accent hover:text-foreground"
        onClick={() => openSessionSchedule({ sessionId, projectId, fresh: true })}
      >
        <Plus className="size-3" /> Add schedule
      </button>
    </div>
  );
}
