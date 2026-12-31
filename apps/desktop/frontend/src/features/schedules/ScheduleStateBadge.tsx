import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ScheduleState } from "./scheduleRows";

const LOOKS: Record<ScheduleState | "archived", { label: string; tone: string }> = {
  running: { label: "Running", tone: "text-status-running" },
  waiting: { label: "Waiting on you", tone: "text-status-waiting" },
  scheduled: { label: "Active", tone: "text-status-success" },
  paused: { label: "Paused", tone: "text-muted-foreground" },
  done: { label: "Done", tone: "text-muted-foreground" },
  expired: { label: "Expired", tone: "text-muted-foreground" },
  archived: { label: "Archived", tone: "text-muted-foreground" },
};

export const stateLabel = (state: ScheduleState | "archived"): string => LOOKS[state].label;

/** Where a schedule stands, beside its name. */
export function ScheduleStateBadge({ state }: { state: ScheduleState | "archived" }) {
  const { label, tone } = LOOKS[state];
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-meta font-medium",
        tone
      )}
    >
      {state === "running" ? (
        <Loader2 className="size-2.5 animate-spin" />
      ) : (
        <span className="size-1.5 rounded-full bg-current" aria-hidden />
      )}
      {label}
    </span>
  );
}
