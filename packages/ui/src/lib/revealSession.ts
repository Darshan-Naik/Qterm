import { unfold, worktreeFoldKey } from "@/features/sidebar/foldState";
import { THIS_MAC_KEY } from "@/features/sidebar/projectBuckets";
import { readMotionLevel } from "@/lib/motion";
import { DEFAULT_SCOPE, persistUIPrefs, uiStore } from "@/store/ui";

/**
 * Brings a session's sidebar row into view and flashes it once: for a
 * session made somewhere the sidebar didn't see it happen (the New tab), so
 * the eye can follow where it went. Folded parents open first.
 */
export const REVEAL_SESSION_EVENT = "qterm:reveal-session";

const ROW_WAIT_MS = 1500;
const FLASH_CLASS = "row-arrive";

function unfoldProject(projectId: string) {
  const state = uiStore.get();
  const key = projectId || DEFAULT_SCOPE;
  const project = state.projects.find((p) => p.id === projectId);
  const next = { ...state.collapsedProjects };
  let changed = false;
  for (const id of [key, project?.groupId, project?.machine ? undefined : THIS_MAC_KEY]) {
    if (id && next[id]) {
      next[id] = false;
      changed = true;
    }
  }
  if (!changed) return;
  uiStore.set({ collapsedProjects: next });
  void persistUIPrefs();
}

export async function revealSessionInSidebar(sessionId: string): Promise<void> {
  const session = uiStore.get().sessions.find((s) => s.id === sessionId);
  if (session) {
    unfoldProject(session.projectId);
    if (session.cwd) unfold(worktreeFoldKey(session.worktree || session.cwd));
    if (session.parentSessionId) unfold(session.parentSessionId);
  }
  window.dispatchEvent(new CustomEvent(REVEAL_SESSION_EVENT, { detail: { sessionId } }));

  const selector = `[data-session-row="${CSS.escape(sessionId)}"]`;
  const deadline = performance.now() + ROW_WAIT_MS;
  let row = document.querySelector<HTMLElement>(selector);
  while (!row && performance.now() < deadline) {
    await new Promise((resolve) => window.setTimeout(resolve, 50));
    row = document.querySelector<HTMLElement>(selector);
  }
  if (!row) return;
  const motion = readMotionLevel();
  row.scrollIntoView({ block: "nearest", behavior: motion === "full" ? "smooth" : "auto" });
  if (motion === "off") return;
  row.classList.remove(FLASH_CLASS);
  // Restart the flash if it is still running from a moment ago.
  void row.offsetWidth;
  row.classList.add(FLASH_CLASS);
  const onEnd = (event: AnimationEvent) => {
    if (event.target !== row) return;
    row.classList.remove(FLASH_CLASS);
    row.removeEventListener("animationend", onEnd);
  };
  row.addEventListener("animationend", onEnd);
}
