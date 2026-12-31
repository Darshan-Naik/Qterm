import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One figure on the schedule's stats line. */
export function ScheduleStat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  tone?: string;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-meta text-muted-foreground">{label}</span>
      <span className={cn("truncate text-base font-semibold leading-none tabular-nums", tone)}>
        {value}
      </span>
      <span className="truncate text-meta text-muted-foreground/70">{hint ?? "\u00a0"}</span>
    </div>
  );
}
