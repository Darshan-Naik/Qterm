import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

type ScheduleStatProps = { label: string; value: ReactNode; hint?: string; tone?: string };

/** One figure in the schedule's row of them. */
export function ScheduleStat({ label, value, hint, tone }: ScheduleStatProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5 bg-panel px-4 py-3.5">
      <span className="text-meta text-muted-foreground">{label}</span>
      <span className={cn("truncate text-lg font-semibold leading-tight tabular-nums", tone)}>{value}</span>
      <span className="truncate text-meta text-muted-foreground/80">{hint ?? "\u00a0"}</span>
    </div>
  );
}
