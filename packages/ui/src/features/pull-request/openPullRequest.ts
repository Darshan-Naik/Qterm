import { gitWorkingPath } from "@/features/git/gitScope";
import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { panelTabId, parsePanelTab, type PullRequestTab } from "@/lib/panelTabs";
import { collectSessionIds, uiStore } from "@/store/ui";

/** Opens a pull request's tab, or the checkout's own when it has no number. */
export function openPullRequestTab(target: Omit<PullRequestTab, "kind">) {
  const tab: PullRequestTab = { kind: "pull-request", ...target };
  // The same pull request read from another checkout is the same tab.
  const open = collectSessionIds(uiStore.get().splitTree).find((id) => {
    const other = parsePanelTab(id);
    return (
      !!target.number &&
      other?.kind === "pull-request" &&
      other.projectId === target.projectId &&
      other.number === target.number
    );
  });
  openWorkspaceTab(open ?? panelTabId(tab), target.projectId);
}

/** Shows one of a project's pull requests, read from the session's worktree when it has one, else from the checkout in front. */
export function openPullRequest(projectId: string, number: number, sessionId?: string) {
  const repoPath = gitWorkingPath(projectId, sessionId ?? uiStore.get().focusedSessionId);
  if (repoPath) openPullRequestTab({ projectId, repoPath, number });
}

/** Shows a checkout's pull requests: the branch's own, every other one, and the form for a new one. */
export function openPullRequests(projectId: string, repoPath?: string) {
  const path = repoPath || gitWorkingPath(projectId, uiStore.get().focusedSessionId);
  if (path) openPullRequestTab({ projectId, repoPath: path });
}
