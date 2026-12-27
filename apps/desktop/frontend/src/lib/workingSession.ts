import type { SessionInfo, UIState } from "../store/types.ts";
import { parsePanelTab } from "./panelTabs.ts";
import { drawerScopeKey } from "./terminalDrawerState.ts";

type State = Pick<UIState, "focusedSessionId" | "lastSessionId" | "sessions">;

/**
 * The session being worked with: the one in front, or, while a file, a diff, a
 * review or a pull request is, the session that was before it. A tab of
 * another project than that session's has none.
 */
export function workingSessionId(s: State): string | null {
  const tab = parsePanelTab(s.focusedSessionId);
  if (!tab) return s.focusedSessionId;
  const last = s.sessions.find((x) => x.id === s.lastSessionId);
  if (!last) return null;
  return !tab.projectId || drawerScopeKey(tab.projectId) === drawerScopeKey(last.projectId) ? last.id : null;
}

export function workingSession(s: State): SessionInfo | undefined {
  const id = workingSessionId(s);
  return id ? s.sessions.find((x) => x.id === id) : undefined;
}
