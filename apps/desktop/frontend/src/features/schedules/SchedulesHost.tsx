import { useCallback, useEffect, useMemo, useState } from "react";
import { HOME_PROJECT_ID, isUnbound } from "@/lib/sessions";
import { invalidateSchedules, useSchedules } from "@/queries";
import { useUI } from "@/store/ui";
import { ScheduleEditorDialog } from "./ScheduleEditorDialog";
import { SchedulesManagerDialog } from "./SchedulesManagerDialog";
import { isOver } from "./scheduleRows";
import type { Schedule } from "./types";

type Mode = "manage" | "create";

export type ScheduleSessionDetail = {
  sessionId: string;
  projectId?: string;
  /** Always start a new schedule, even if the session already has one. */
  fresh?: boolean;
};

type SessionEditorState = {
  sessionId: string;
  projectId: string;
  editing: Schedule | null;
};

/** Global host for schedule dialogs (palette, project menu, session menu, shortcuts). */
export function SchedulesHost() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("manage");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sessionEditor, setSessionEditor] = useState<SessionEditorState | null>(null);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const activeScope = useUI((s) => s.activeScope);
  const { data: schedulesData } = useSchedules();
  const schedules = useMemo(
    () => ((schedulesData as Schedule[] | undefined) || []).filter((a) => !a.archivedAt),
    [schedulesData]
  );

  const resolveProjectId = useCallback(
    (hint?: string | null) => {
      if (hint && projects.some((p) => p.id === hint)) return hint;
      const session = sessions.find((x) => x.id === focusedSessionId);
      if (session) return !isUnbound(session.projectId) ? session.projectId : null;
      if (activeScope && !isUnbound(activeScope) && projects.some((p) => p.id === activeScope)) {
        return activeScope;
      }
      return null;
    },
    [projects, sessions, focusedSessionId, activeScope]
  );

  useEffect(() => {
    const onNew = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail;
      setSessionEditor(null);
      setProjectId(resolveProjectId(detail?.projectId));
      setMode("create");
      setOpen(true);
    };
    const onManage = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail;
      setSessionEditor(null);
      // Only scope to a project when asked for one; from the palette, show every schedule.
      setProjectId(detail?.projectId ? resolveProjectId(detail.projectId) : null);
      setMode("manage");
      setOpen(true);
    };
    const onScheduleSession = (e: Event) => {
      const detail = (e as CustomEvent<ScheduleSessionDetail>).detail;
      if (!detail?.sessionId) return;
      const existing = detail.fresh
        ? null
        : schedules.find((a) => a.sessionId === detail.sessionId && !isOver(a)) ?? null;
      const session = sessions.find((s) => s.id === detail.sessionId);
      // A bot or Home session belongs to no project: its schedules are filed under Home.
      const targetProjectId =
        existing?.projectId ||
        (session?.botId || isUnbound(detail.projectId || session?.projectId || "")
          ? HOME_PROJECT_ID
          : resolveProjectId(detail.projectId || session?.projectId) || HOME_PROJECT_ID);
      setOpen(false);
      setSessionEditor({
        sessionId: detail.sessionId,
        projectId: targetProjectId,
        editing: existing,
      });
    };
    const onEdit = (e: Event) => {
      const editing = (e as CustomEvent<Schedule>).detail;
      if (!editing?.id) return;
      setOpen(false);
      setSessionEditor({ sessionId: editing.sessionId ?? "", projectId: editing.projectId, editing });
    };
    window.addEventListener("qterm:edit-schedule", onEdit);
    window.addEventListener("qterm:new-schedule", onNew);
    window.addEventListener("qterm:manage-schedules", onManage);
    window.addEventListener("qterm:schedule-session", onScheduleSession);
    return () => {
      window.removeEventListener("qterm:edit-schedule", onEdit);
      window.removeEventListener("qterm:new-schedule", onNew);
      window.removeEventListener("qterm:manage-schedules", onManage);
      window.removeEventListener("qterm:schedule-session", onScheduleSession);
    };
  }, [resolveProjectId, schedules, sessions, projects]);

  return (
    <>
      <SchedulesManagerDialog
        open={open}
        projectId={projectId}
        createOnOpen={mode === "create"}
        onClose={() => setOpen(false)}
      />
      <ScheduleEditorDialog
        open={sessionEditor !== null}
        projectId={sessionEditor?.projectId || ""}
        editing={sessionEditor?.editing ?? null}
        sessionId={sessionEditor?.sessionId}
        onClose={() => setSessionEditor(null)}
        onSaved={() => {
          invalidateSchedules();
          setSessionEditor(null);
        }}
      />
    </>
  );
}

export function openSchedulesManager(projectId?: string) {
  window.dispatchEvent(
    new CustomEvent("qterm:manage-schedules", { detail: { projectId } })
  );
}

export function openNewSchedule(projectId?: string) {
  window.dispatchEvent(new CustomEvent("qterm:new-schedule", { detail: { projectId } }));
}

/** Opens a schedule's editor from any list of them. */
export function editSchedule(schedule: Schedule) {
  window.dispatchEvent(new CustomEvent("qterm:edit-schedule", { detail: schedule }));
}

export function openSessionSchedule(detail: ScheduleSessionDetail) {
  window.dispatchEvent(new CustomEvent("qterm:schedule-session", { detail }));
}
