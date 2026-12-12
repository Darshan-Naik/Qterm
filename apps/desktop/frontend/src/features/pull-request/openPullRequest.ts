import { useSyncExternalStore } from "react";
import { openGitToolkitAt, resolveGitTarget } from "@/features/git/gitScope";
import { uiStore } from "@/store/ui";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

/** A PR someone asked to see; the panel picks it up when it opens. */
export type PullRequestRequest = { projectId: string; number: number; token: number };

let requested: PullRequestRequest | null = null;
const listeners = new Set<() => void>();

function set(next: PullRequestRequest | null) {
  requested = next;
  for (const l of listeners) l();
}

export function useRequestedPullRequest(): PullRequestRequest | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => requested
  );
}

export function clearRequestedPullRequest(token: number) {
  if (requested?.token === token) set(null);
}

/**
 * Shows one PR in the app's PR panel. With a session, the panel reads that
 * session's checkout (its worktree, when it has one).
 */
export async function openPullRequest(projectId: string, number: number, sessionId?: string) {
  set({ projectId, number, token: Date.now() });
  if (sessionId) {
    await openGitToolkitAt(
      { projectId, paneId: `session:${sessionId}`, view: "main", openPullRequests: true },
      sessionId
    );
    return;
  }
  const target = resolveGitTarget();
  const own = target && target.projectId === projectId;
  await openGitToolkitAt(
    {
      projectId,
      paneId: own ? target.paneId : `project:${projectId}`,
      view: "main",
      openPullRequests: true,
    },
    own ? uiStore.get().focusedSessionId : null
  );
}

let listening = false;

/** Extensions ask main to open a PR; main checks it and emits `pr:open`. */
export function listenForPullRequestOpens() {
  if (listening) return;
  listening = true;
  EventsOn("pr:open", (payload: { projectId?: string; number?: number }) => {
    if (payload?.projectId && payload.number) void openPullRequest(payload.projectId, payload.number);
  });
}
