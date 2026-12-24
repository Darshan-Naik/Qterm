import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import { useAutomations } from "@/queries";
import type { Automation } from "./types";

/** An automation tab's label in a pane's tab strip: its name, kept current on rename. */
export function AutomationTabTitle({ automationId }: { automationId: string }) {
  const { data } = useAutomations();
  const found = useMemo(
    () => ((data as Automation[] | undefined) || []).find((a) => a.id === automationId)?.name,
    [data, automationId]
  );
  const name = found || "Automation";
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4" title={name}>
      <CalendarClock className="size-3.5 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </span>
  );
}
