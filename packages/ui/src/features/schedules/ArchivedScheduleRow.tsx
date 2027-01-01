import { CalendarClock, RotateCcw, Trash2 } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { scheduleActions } from "./scheduleActions";
import type { Schedule } from "./types";

/** One archived schedule in the sidebar archive: restore (paused) or delete on hover. */
export function ArchivedScheduleRow({ schedule }: { schedule: Schedule }) {
  return (
    <div className="group/arch relative flex items-center gap-2 rounded-md px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground hover:pr-14">
      <CalendarClock className="size-3 shrink-0 opacity-70" />
      <span className="min-w-0 flex-1 truncate" title={schedule.name}>
        {schedule.name}
      </span>
      <span className="shrink-0 text-micro text-muted-foreground/70 group-hover/arch:hidden pointer-coarse:hidden">
        Schedule
      </span>
      <div className="pointer-events-none absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity duration-150 group-hover/arch:pointer-events-auto group-hover/arch:opacity-100 pointer-coarse:pointer-events-auto pointer-coarse:opacity-100">
        <WithTooltip label="Restore paused">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
            aria-label="Restore schedule"
            onClick={() => void scheduleActions.restore(schedule)}
          >
            <RotateCcw className="size-3" />
          </button>
        </WithTooltip>
        <WithTooltip label="Delete forever">
          <button
            type="button"
            className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive"
            aria-label="Delete schedule forever"
            onClick={() => void scheduleActions.remove(schedule)}
          >
            <Trash2 className="size-3" />
          </button>
        </WithTooltip>
      </div>
    </div>
  );
}
