import { isUnbound } from "@/lib/sessions";
import type { UIState } from "@/store/ui";

/** The project the user is in: the focused session's (null for Home), else the active scope when it is a project. */
export function selectActiveProjectId(s: UIState): string | null {
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (session) return !isUnbound(session.projectId) ? session.projectId : null;
  if (!isUnbound(s.activeScope) && s.projects.some((p) => p.id === s.activeScope)) return s.activeScope;
  return null;
}
