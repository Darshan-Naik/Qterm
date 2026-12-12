import { useMemo, useState } from "react";
import { CalendarClock, ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { focusSession } from "@/lib/sessions";
import { invalidateAutomations, useAutomations } from "@/queries";
import { formatNextRun, scheduleLabel } from "./format";
import { AutomationEditorDialog } from "./AutomationEditorDialog";
import type { Automation } from "./types";

/** Quiet automations nest under a project row. */
export function ProjectAutomations({ projectId }: { projectId: string }) {
  const { data } = useAutomations();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Automation | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [now] = useState(() => Date.now());

  const items = useMemo(() => {
    const list = ((data as Automation[]) || []).filter((a) => a.projectId === projectId);
    return list;
  }, [data, projectId]);

  if (items.length === 0) return null;

  return (
    <div className="ml-4 mt-0.5">
      <Collapsible open={open} onOpenChange={setOpen}>
        <button
          type="button"
          className="flex w-full items-center gap-1 rounded-md px-1.5 py-1 text-left text-[11px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
          onClick={() => setOpen((v) => !v)}
        >
          <ChevronRight
            className={cn("size-3 shrink-0 opacity-70 transition-transform", open && "rotate-90")}
          />
          <CalendarClock className="size-3 shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate">Automations</span>
          <span className="tabular-nums opacity-70">{items.length}</span>
        </button>
        <CollapsibleContent>
          <ul className="mt-0.5 space-y-0.5 border-l border-sidebar-border/50 pl-2">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={cn(
                    "flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-[12px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground",
                    !item.enabled && "opacity-55"
                  )}
                  onClick={() => {
                    setEditing(item);
                    setEditorOpen(true);
                  }}
                  onDoubleClick={() => {
                    if (item.sessionId) focusSession(item.sessionId);
                  }}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate leading-snug">{item.name}</span>
                    <span className="block truncate text-[10px] opacity-70">
                      {scheduleLabel(item.schedule)}
                      {item.enabled ? ` · ${formatNextRun(item.nextRunAt, now)}` : " · Paused"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </Collapsible>
      <AutomationEditorDialog
        open={editorOpen}
        projectId={projectId}
        editing={editing}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        onSaved={() => invalidateAutomations()}
      />
    </div>
  );
}
