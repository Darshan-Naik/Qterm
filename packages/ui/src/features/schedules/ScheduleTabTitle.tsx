import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import { useSchedules } from "@/queries";
import type { Schedule } from "./types";

/** A schedule tab's label in a pane's tab strip: its name, kept current on rename. */
export function ScheduleTabTitle({ scheduleId }: { scheduleId: string }) {
  const { data } = useSchedules();
  const found = useMemo(
    () => ((data as Schedule[] | undefined) || []).find((a) => a.id === scheduleId)?.name,
    [data, scheduleId]
  );
  const name = found || "Schedule";
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4" title={name}>
      <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </span>
  );
}
