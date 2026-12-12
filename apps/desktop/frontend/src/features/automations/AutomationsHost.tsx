import { useCallback, useEffect, useState } from "react";
import { isUnbound } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { AutomationsManagerDialog } from "./AutomationsManagerDialog";

type Mode = "manage" | "create";

/** Global host for automation dialogs (palette, project menu, shortcuts). */
export function AutomationsHost() {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("manage");
  const [projectId, setProjectId] = useState<string | null>(null);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const activeScope = useUI((s) => s.activeScope);

  const resolveProjectId = useCallback(
    (hint?: string | null) => {
      if (hint && projects.some((p) => p.id === hint)) return hint;
      const session = sessions.find((x) => x.id === focusedSessionId);
      if (session && !isUnbound(session.projectId)) return session.projectId;
      if (activeScope && !isUnbound(activeScope) && projects.some((p) => p.id === activeScope)) {
        return activeScope;
      }
      return projects[0]?.id ?? null;
    },
    [projects, sessions, focusedSessionId, activeScope]
  );

  useEffect(() => {
    const onNew = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail;
      setProjectId(resolveProjectId(detail?.projectId));
      setMode("create");
      setOpen(true);
    };
    const onManage = (e: Event) => {
      const detail = (e as CustomEvent<{ projectId?: string }>).detail;
      setProjectId(resolveProjectId(detail?.projectId));
      setMode("manage");
      setOpen(true);
    };
    window.addEventListener("qterm:new-automation", onNew);
    window.addEventListener("qterm:manage-automations", onManage);
    return () => {
      window.removeEventListener("qterm:new-automation", onNew);
      window.removeEventListener("qterm:manage-automations", onManage);
    };
  }, [resolveProjectId]);

  return (
    <AutomationsManagerDialog
      open={open}
      projectId={projectId}
      createOnOpen={mode === "create"}
      onClose={() => setOpen(false)}
    />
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
