import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import { projectAccent } from "@/lib/projectColors";
import { useAutomations } from "@/queries";
import { useUI } from "@/store/ui";
import type { Automation } from "./types";

/** An automation tab's label in a pane's tab strip: its name, kept current on rename. */
export function AutomationTabTitle({ automationId }: { automationId: string }) {
  const { data } = useAutomations();
  const automation = useMemo(
    () => ((data as Automation[] | undefined) || []).find((a) => a.id === automationId),
    [data, automationId]
  );
  const color = useUI((s) => s.projects.find((p) => p.id === automation?.projectId)?.color);
  const name = automation?.name || "Automation";
  return (
    <span className="flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4" title={name}>
      <CalendarClock
        className="size-3.5 shrink-0 text-muted-foreground"
        style={color ? { color: projectAccent(color) } : undefined}
      />
      <span className="min-w-0 flex-1 truncate">{name}</span>
    </span>
  );
}
