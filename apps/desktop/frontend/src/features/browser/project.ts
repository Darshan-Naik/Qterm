import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import type { UIState } from "@/store/types";

/** The project the browser works in: the open panel's, else the focused session's (or Home). */
export function browserProjectOf(s: UIState): string {
  if (s.browserPanel?.projectId) return s.browserPanel.projectId;
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (session) return isUnbound(session.projectId) ? DEFAULT_SCOPE : session.projectId;
  if (s.activeScope && !isUnbound(s.activeScope) && s.projects.some((p) => p.id === s.activeScope)) {
    return s.activeScope;
  }
  return DEFAULT_SCOPE;
}
