import { landingSession } from "@/features/sidebar/projectBuckets";
import { followSidebarPlace } from "@/features/new-chat/newChatDraft";
import { openNewChat } from "@/features/new-chat/newChatTab";
import { checkoutId } from "@/lib/checkout";
import { listedSessions } from "@/lib/listedSession";
import { collectSessionIds, uiStore, type SessionInfo } from "@/store/ui";
import { focusSession, setActiveScope } from "./sessions";

/** Makes a project the active one and shows the session the user was last in there. */
export async function goToProject(projectId: string) {
  await setActiveScope(projectId);
  await showLastSession((s) => s.projectId === projectId);
}

/** Makes a worktree the place the sidebar is on, leaving what is open as it is. */
export async function pickWorktree(projectId: string, worktree: string) {
  await setActiveScope(projectId);
  uiStore.set({ activeCheckout: checkoutId(projectId, worktree) });
}

/**
 * Makes a worktree the place the user is in, on the session they were last in
 * there. With none there, on the New tab: nothing starts until it is sent.
 */
export async function goToWorktree(projectId: string, worktree: string) {
  await pickWorktree(projectId, worktree);
  if (await showLastSession((s) => s.projectId === projectId && s.worktree === worktree)) return;
  followSidebarPlace();
  openNewChat();
}

async function showLastSession(isThere: (s: SessionInfo) => boolean): Promise<boolean> {
  const { sessions, splitTree, sessionActivityAt } = uiStore.get();
  const own = listedSessions(sessions).filter(isThere);
  const landing = landingSession(own, new Set(collectSessionIds(splitTree)), sessionActivityAt);
  // One not open yet takes the preview tab, so going through places doesn't pile up tabs.
  if (landing) await focusSession(landing.id, { mode: "preview" });
  return !!landing;
}
