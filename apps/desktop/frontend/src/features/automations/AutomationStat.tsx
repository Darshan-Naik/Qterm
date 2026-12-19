import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One figure on the automation's stats line. */
export function AutomationStat({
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
      <span className="text-[10.5px] text-muted-foreground">{label}</span>
      <span className={cn("truncate text-[16px] font-semibold leading-none tabular-nums", tone)}>
        {value}
      </span>
      <span className="truncate text-[10.5px] text-muted-foreground/70">{hint ?? "\u00a0"}</span>
    </div>
  );
}
