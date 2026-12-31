import { ShieldOff } from "lucide-react";
import type { ScheduleExecution } from "./types";

/** Said wherever a schedule is set up to run with nobody there to ask and nothing it has to ask for. */
export function ScheduleAccessHint({ execution, isNew }: { execution: ScheduleExecution | null; isNew: boolean }) {
  if (execution?.permissionMode !== "full-access") return null;
  return (
    <p className="flex items-center gap-1.5 text-meta text-status-error">
      <ShieldOff className="size-3.5 shrink-0" />
      {isNew ? "Runs unattended, so it starts with full access." : "Runs unattended with full access."}
    </p>
  );
}
