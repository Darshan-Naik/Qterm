import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Pause, Play, Plus } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  DeleteAutomation,
  RunAutomationNow,
  SetAutomationEnabled,
} from "../../../wailsjs/go/main/App";
import { focusSession } from "@/lib/sessions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { invalidateAutomations, useAutomations } from "@/queries";
import { useUI } from "@/store/ui";
import { AutomationEditorDialog } from "./AutomationEditorDialog";
import { formatNextRun, scheduleLabel } from "./format";
import type { Automation } from "./types";

type Props = {
  open: boolean;
  projectId?: string | null;
  onClose: () => void;
  /** When true, open the create editor as soon as the manager mounts open. */
  createOnOpen?: boolean;
};

/** Project/palette surface for scheduled prompts. Not a left-rail section. */
export function AutomationsManagerDialog({
  open,
  projectId: preferredProjectId,
  onClose,
  createOnOpen = false,
}: Props) {
  const { data } = useAutomations();
  const items = useMemo(() => ((data as Automation[]) || []).slice(), [data]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Automation | null>(null);
  const [now, setNow] = useState(Date.now());
  const createOnceRef = useRef(false);
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);

  const projectId = useMemo(() => {
    if (preferredProjectId && projects.some((p) => p.id === preferredProjectId)) {
      return preferredProjectId;
    }
    if (projects.some((p) => p.id === activeScope)) return activeScope;
    return projects[0]?.id || "";
  }, [preferredProjectId, activeScope, projects]);

  const visible = useMemo(() => {
    if (!preferredProjectId) return items;
    return items.filter((a) => a.projectId === preferredProjectId);
  }, [items, preferredProjectId]);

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
    if (!open) {
      createOnceRef.current = false;
      setEditorOpen(false);
      setEditing(null);
      return;
    }
    const off = EventsOn("automations:changed", () => refresh());
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      off?.();
      window.clearInterval(tick);
    };
  }, [open, refresh]);

  useEffect(() => {
    if (!open || !createOnOpen || createOnceRef.current) return;
    createOnceRef.current = true;
    onCreate();
  }, [open, createOnOpen, onCreate]);

  return (
    <>
      <Dialog
        open={open && !editorOpen}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <DialogContent className="max-w-md gap-0 p-0 sm:max-w-lg">
          <DialogHeader className="border-b border-border/50 px-4 py-3">
            <DialogTitle className="text-[14px]">Automations</DialogTitle>
            <DialogDescription className="text-[12px]">
              Scheduled prompts for a project. Create and manage them here, not in the sessions rail.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <div className="truncate text-[12px] text-muted-foreground">
              {projects.find((p) => p.id === projectId)?.name || "No project"}
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 gap-1 px-2 text-[11px]"
              disabled={!projectId}
              onClick={onCreate}
            >
              <Plus className="size-3.5" />
              New
            </Button>
          </div>

          <div className="max-h-[min(50vh,22rem)] overflow-y-auto px-2 pb-3">
            {visible.length === 0 ? (
              <button
                type="button"
                className="mt-1 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] leading-snug text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                onClick={onCreate}
                disabled={!projectId}
              >
                <CalendarClock className="size-4 shrink-0 opacity-60" />
                <span>New automation</span>
              </button>
            ) : (
              <ul className="space-y-0.5">
                {visible.map((item) => {
                  const projectName = projects.find((p) => p.id === item.projectId)?.name;
                  return (
                    <li key={item.id}>
                      <div
                        className={cn(
                          "group flex w-full items-start gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-accent/50",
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
                          <div className="truncate text-[13px] leading-snug">{item.name}</div>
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
                                void SetAutomationEnabled(item.id, !item.enabled).then(() =>
                                  refresh()
                                )
                              }
                            >
                              {item.enabled ? (
                                <Pause className="size-3" />
                              ) : (
                                <Play className="size-3" />
                              )}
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
          </div>
        </DialogContent>
      </Dialog>

      <AutomationEditorDialog
        open={editorOpen}
        projectId={editing?.projectId || projectId}
        editing={editing}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          refresh();
          setEditorOpen(false);
          setEditing(null);
        }}
      />
    </>
  );
}
