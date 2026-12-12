import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import type { UIState } from "@/store/types";

/** The project the browser works in: the open panel's, else the focused session's. */
export function browserProjectOf(s: UIState): string {
  if (s.browserPanel?.projectId) return s.browserPanel.projectId;
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (session && !isUnbound(session.projectId)) return session.projectId;
  if (s.activeScope && !isUnbound(s.activeScope) && s.projects.some((p) => p.id === s.activeScope)) {
    return s.activeScope;
  }
  return s.projects[0]?.id ?? DEFAULT_SCOPE;
}
