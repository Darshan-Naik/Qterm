import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { HOME_PROJECT_ID } from "@/lib/sessions";
import { invalidateSchedules, useSchedules } from "@/queries";
import { useUI } from "@/store/ui";
import { ScheduleEditorDialog } from "./ScheduleEditorDialog";
import { ScheduleManagerRow } from "./ScheduleManagerRow";
import type { Schedule } from "./types";

type Props = {
  open: boolean;
  projectId?: string | null;
  onClose: () => void;
  /** When true, open the create editor as soon as the manager mounts open. */
  createOnOpen?: boolean;
};

/** Project/palette surface for scheduled prompts, live status, and run history. */
export function SchedulesManagerDialog({
  open,
  projectId: preferredProjectId,
  onClose,
  createOnOpen = false,
}: Props) {
  const { data } = useSchedules();
  const items = useMemo(() => ((data as Schedule[]) || []).filter((a) => !a.archivedAt), [data]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [now, setNow] = useState(Date.now());
  const createOnceRef = useRef(false);
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);

  const projectId = useMemo(() => {
    if (preferredProjectId && projects.some((p) => p.id === preferredProjectId)) {
      return preferredProjectId;
    }
    if (projects.some((p) => p.id === activeScope)) return activeScope;
    return projects[0]?.id || HOME_PROJECT_ID;
  }, [preferredProjectId, activeScope, projects]);
  const scopedProject = preferredProjectId ? projects.find((p) => p.id === preferredProjectId) : undefined;

  const visible = useMemo(() => {
    if (!preferredProjectId) return items;
    return items.filter((a) => a.projectId === preferredProjectId);
  }, [items, preferredProjectId]);

  const refresh = useCallback(() => {
    invalidateSchedules();
  }, []);

  const onCreate = useCallback(() => {
    setEditorOpen(true);
  }, []);

  useEffect(() => {
    if (!open) {
      createOnceRef.current = false;
      setEditorOpen(false);
      return;
    }
    const off = EventsOn("schedules:changed", () => refresh());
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
        <DialogContent size="lg">
          <DialogHeader>
            <DialogTitle>Schedules</DialogTitle>
            <DialogDescription>
              Prompts sent to the agent at set times, or once.
            </DialogDescription>
          </DialogHeader>

          <div className="flex shrink-0 items-center justify-between gap-2 px-5 py-2">
            <div className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              {scopedProject ? (
                <>
                  <ProjectDot color={scopedProject.color} />
                  <span className="truncate">{scopedProject.name}</span>
                </>
              ) : (
                <span className="truncate">All schedules</span>
              )}
            </div>
            <Button
              size="sm"
              onClick={onCreate}
            >
              <Plus /> New schedule
            </Button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {visible.length === 0 ? (
              <EmptyState
                look="compact"
                icon={CalendarClock}
                title="Nothing scheduled"
                description="Have the agent do something at set times, or once."
              />
            ) : (
              <ul className="space-y-1">
                {visible.map((item) => (
                  <ScheduleManagerRow key={item.id} schedule={item} now={now} onLeave={onClose} />
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ScheduleEditorDialog
        open={editorOpen}
        projectId={projectId}
        editing={null}
        onClose={() => setEditorOpen(false)}
        onSaved={() => {
          refresh();
          setEditorOpen(false);
          // What was just made has opened as a tab.
          onClose();
        }}
      />
    </>
  );
}
