import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarClock, Plus } from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  const [editing, setEditing] = useState<Schedule | null>(null);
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
  const current = projects.find((p) => p.id === projectId);

  const visible = useMemo(() => {
    if (!preferredProjectId) return items;
    return items.filter((a) => a.projectId === preferredProjectId);
  }, [items, preferredProjectId]);

  const refresh = useCallback(() => {
    invalidateSchedules();
  }, []);

  const onCreate = useCallback(() => {
    if (!projectId) {
      toast.error("Add a project first.");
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
              {current ? <ProjectDot color={current.color} /> : null}
              <span className="truncate">{current?.name || "No project"}</span>
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 gap-1 px-2 text-meta"
              disabled={!projectId}
              onClick={onCreate}
            >
              <Plus className="size-3.5" />
              New
            </Button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
            {visible.length === 0 ? (
              <button
                type="button"
                className="mt-1 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm leading-snug text-muted-foreground hover:bg-hover hover:text-foreground disabled:opacity-50"
                onClick={onCreate}
                disabled={!projectId}
              >
                <CalendarClock className="size-4 shrink-0 opacity-60" />
                <span>New schedule</span>
              </button>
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
          // What was just made has opened as a tab.
          if (!editing) onClose();
        }}
      />
    </>
  );
}
