import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { isUnbound } from "@/lib/sessions";
import { invalidateAutomations, useAutomations } from "@/queries";
import { useUI } from "@/store/ui";
import { AutomationEditorDialog } from "./AutomationEditorDialog";
import { AutomationsManagerDialog } from "./AutomationsManagerDialog";
import type { Automation } from "./types";

type Mode = "manage" | "create";

export type ScheduleSessionDetail = {
  sessionId: string;
  projectId?: string;
  automationId?: string;
  /** Always start a new schedule, even if the session already has one. */
  fresh?: boolean;
};

type SessionEditorState = {
  sessionId: string;
  projectId: string;
  editing: Automation | null;
};

/** Global host for automation dialogs (palette, project menu, session menu, shortcuts). */
export function AutomationsHost() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("manage");
  const [projectId, setProjectId] = useState<string | null>(null);
  const [sessionEditor, setSessionEditor] = useState<SessionEditorState | null>(null);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const activeScope = useUI((s) => s.activeScope);
  const { data: automationsData } = useAutomations();
  const automations = useMemo(
    () => ((automationsData as Automation[] | undefined) || []).filter((a) => !a.archivedAt),
    [automationsData]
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
      setProjectId(resolveProjectId(detail?.projectId));
      setMode("manage");
      setOpen(true);
    };
    const onScheduleSession = (e: Event) => {
      const detail = (e as CustomEvent<ScheduleSessionDetail>).detail;
      if (!detail?.sessionId) return;
      const existing = detail.fresh
        ? null
        : (detail.automationId
          ? automations.find((a) => a.id === detail.automationId)
          : undefined) ??
        automations.find((a) => a.sessionId === detail.sessionId) ??
        null;
      const session = sessions.find((s) => s.id === detail.sessionId);
      const targetProjectId =
        existing?.projectId ||
        resolveProjectId(detail.projectId || session?.projectId) ||
        projects[0]?.id ||
        "";
      if (!targetProjectId) {
        toast.error("Add a project first.");
        return;
      }
      setOpen(false);
      setSessionEditor({
        sessionId: detail.sessionId,
        projectId: targetProjectId,
        editing: existing,
      });
    };
    window.addEventListener("qterm:new-automation", onNew);
    window.addEventListener("qterm:manage-automations", onManage);
    window.addEventListener("qterm:schedule-session", onScheduleSession);
    return () => {
      window.removeEventListener("qterm:new-automation", onNew);
      window.removeEventListener("qterm:manage-automations", onManage);
      window.removeEventListener("qterm:schedule-session", onScheduleSession);
    };
  }, [resolveProjectId, automations, sessions, projects]);

  return (
    <>
      <AutomationsManagerDialog
        open={open}
        projectId={projectId}
        createOnOpen={mode === "create"}
        onClose={() => setOpen(false)}
      />
      <AutomationEditorDialog
        open={sessionEditor !== null}
        projectId={sessionEditor?.projectId || ""}
        editing={sessionEditor?.editing ?? null}
        sessionId={sessionEditor?.sessionId}
        onClose={() => setSessionEditor(null)}
        onSaved={() => {
          invalidateAutomations();
          setSessionEditor(null);
        }}
      />
    </>
  );
}

export function openAutomationsManager(projectId?: string) {
  window.dispatchEvent(
    new CustomEvent("qterm:manage-automations", { detail: { projectId } })
  );
}

export function openNewAutomation(projectId?: string) {
  window.dispatchEvent(new CustomEvent("qterm:new-automation", { detail: { projectId } }));
}

export function openSessionSchedule(detail: ScheduleSessionDetail) {
  window.dispatchEvent(new CustomEvent("qterm:schedule-session", { detail }));
}
