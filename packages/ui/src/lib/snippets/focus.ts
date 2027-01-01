import { uiStore } from "@/store/store";

/** The project of the focused terminal, else the active one. Null at home. */
export function focusedProjectId(): string | null {
  const { focusedSessionId, sessions, activeScope, projects } = uiStore.get();
  const session = focusedSessionId ? sessions.find((s) => s.id === focusedSessionId) : undefined;
  const id = session ? session.projectId : activeScope;
  return id && projects.some((p) => p.id === id) ? id : null;
}
