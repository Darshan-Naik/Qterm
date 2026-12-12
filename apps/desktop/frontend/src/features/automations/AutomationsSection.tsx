import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Pause, Play, Plus } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  DeleteAutomation,
  RunAutomationNow,
  SetAutomationEnabled,
} from "../../../wailsjs/go/main/App";
import { focusSession } from "@/lib/sessions";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { invalidateAutomations, useAutomations } from "@/queries";
import { useUI } from "@/store/ui";
import {
  SIDEBAR_PROJECTS_STICKY_H,
  SIDEBAR_STICKY_SEAL,
} from "@/features/sidebar/sidebarLayout";
import { AutomationEditorDialog } from "./AutomationEditorDialog";
import { formatNextRun, scheduleLabel } from "./format";
import type { Automation } from "./types";

export function AutomationsSection() {
  const { data } = useAutomations();
  const items = useMemo(() => ((data as Automation[]) || []).slice(), [data]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Automation | null>(null);
  const [now, setNow] = useState(Date.now());
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);

  const projectId = useMemo(() => {
    if (projects.some((p) => p.id === activeScope)) return activeScope;
    return projects[0]?.id || "";
  }, [activeScope, projects]);

  const refresh = useCallback(() => {
    invalidateAutomations();
  }, []);

  const onCreate = useCallback(() => {
    if (!projectId) {
      window.alert("Add a project first.");
      return;
    }
    setEditing(null);
    setEditorOpen(true);
  }, [projectId]);

  useEffect(() => {
    const off = EventsOn("automations:changed", () => refresh());
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    const onNew = () => onCreate();
    window.addEventListener("qterm:new-automation", onNew);
    return () => {
      off?.();
      window.clearInterval(tick);
      window.removeEventListener("qterm:new-automation", onNew);
    };
  }, [refresh, onCreate]);

  return (
    <div className="mt-1">
      <div
        className={cn(
          "sticky top-0 z-20 -mx-3 flex items-center bg-sidebar px-3",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
          <div className="min-w-0 flex-1 px-1.5 text-[12px] leading-none text-muted-foreground">
            Automations
          </div>
          <WithTooltip label="New automation">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground opacity-75"
              onClick={onCreate}
            >
              <Plus className="size-4" />
            </Button>
          </WithTooltip>
        </div>
      </div>

      {items.length === 0 ? (
        <button
          type="button"
          className="mt-0.5 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-snug text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
          onClick={onCreate}
        >
          <CalendarClock className="size-4 shrink-0 opacity-60" />
          <span>New automation</span>
        </button>
      ) : (
        <ul className="mt-0.5 space-y-0.5">
          {items.map((item) => {
            const projectName = projects.find((p) => p.id === item.projectId)?.name;
            return (
              <li key={item.id}>
                <div
                  className={cn(
                    "group flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-sidebar-accent/50",
                    !item.enabled && "opacity-60"
                  )}
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => {
                      setEditing(item);
                      setEditorOpen(true);
                    }}
                    onDoubleClick={() => {
                      if (item.sessionId) focusSession(item.sessionId);
                    }}
                  >
                    <div className="truncate text-[13px] leading-snug text-sidebar-foreground">
                      {item.name}
                    </div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {scheduleLabel(item.schedule)}
                      {item.enabled ? ` · ${formatNextRun(item.nextRunAt, now)}` : " · paused"}
                      {projectName ? ` · ${projectName}` : ""}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <WithTooltip label={item.enabled ? "Pause" : "Resume"}>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6 text-muted-foreground"
                        onClick={() =>
                          void SetAutomationEnabled(item.id, !item.enabled).then(() => refresh())
                        }
                      >
                        {item.enabled ? <Pause className="size-3" /> : <Play className="size-3" />}
                      </Button>
                    </WithTooltip>
                    <WithTooltip label="Run now">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6 text-muted-foreground"
                        onClick={() => void RunAutomationNow(item.id).then(() => refresh())}
                      >
                        <Play className="size-3 fill-current" />
                      </Button>
                    </WithTooltip>
                    <WithTooltip label="Delete">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6 text-muted-foreground"
                        onClick={() => {
                          if (!window.confirm(`Delete “${item.name}”?`)) return;
                          void DeleteAutomation(item.id).then(() => refresh());
                        }}
                      >
                        <span className="text-[11px]">×</span>
                      </Button>
                    </WithTooltip>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <AutomationEditorDialog
        open={editorOpen}
        projectId={editing?.projectId || projectId}
        editing={editing}
        onClose={() => setEditorOpen(false)}
        onSaved={refresh}
      />
    </div>
  );
}
