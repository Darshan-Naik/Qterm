import { confirm } from "@/lib/confirm";
import { settleFolders } from "@/lib/askUnsaved";
import { splitCheckoutId } from "@/lib/checkout";
import { detachTab } from "@/lib/panes";
import { parsePanelTab } from "@/lib/panelTabs";
import { invalidateGit } from "@/queries";
import { collectSessionIds, uiStore } from "@/store/ui";
import { RemoveWorktree, UnsavedIn } from "../../wailsjs/go/main/App";

/** Open sessions, files, diffs, reviews and pull requests of a worktree. */
function tabsIn(worktree: string, knownSessionIds: Set<string>): string[] {
  const { splitTree, sessions } = uiStore.get();
  const byId = new Map(sessions.map((s) => [s.id, s]));
  return collectSessionIds(splitTree).filter(
    (id) =>
      parsePanelTab(id)?.repoPath === worktree ||
      byId.get(id)?.worktree === worktree ||
      knownSessionIds.has(id)
  );
}

/**
 * Delete a worktree, asking again before anything the user would lose: work
 * that isn't committed, or a cleanup script that failed. The first question,
 * whether to delete it at all, is the caller's.
 *
 * Returns "" once it is gone, null when the user backed out, else what went
 * wrong. With `ask` off nothing is asked, and one with something to lose stays:
 * for several at once, where the caller says which did.
 */
export async function removeWorktree(
  repoPath: string,
  worktreePath: string,
  label: string,
  { ask = true }: { ask?: boolean } = {}
): Promise<string | null> {
  if (!ask) {
    if ((await UnsavedIn([worktreePath]))?.length) return "Unsaved changes";
  } else if (!(await settleFolders([worktreePath]))) return null;
  const choice = { force: false, skipCleanup: false };
  for (;;) {
    // Capture before RemoveWorktree, since Go may remove these sessions from store before returning.
    const worktreeSessions = new Set(
      uiStore.get().sessions.filter((s) => s.worktree === worktreePath).map((s) => s.id)
    );
    let res: Awaited<ReturnType<typeof RemoveWorktree>>;
    try {
      res = await RemoveWorktree(repoPath, worktreePath, choice);
    } catch (e) {
      return String((e as { message?: string })?.message || e || "Could not remove the worktree.");
    }
    if (res.ok) {
      invalidateGit(repoPath);
      invalidateGit(worktreePath);
      const picked = uiStore.get().activeCheckout;
      if (picked && splitCheckoutId(picked).worktree === worktreePath) uiStore.set({ activeCheckout: null });
      void detachTab(...tabsIn(worktreePath, worktreeSessions));
      return "";
    }
    if (!ask) return res.dirty ? "Uncommitted changes" : res.cleanupFailed ? "The cleanup script failed" : res.error || "Could not remove it";
    if (res.dirty && !choice.force) {
      const discard = await confirm({
        title: `“${label}” has uncommitted changes`,
        description: "Removing it discards them.",
        confirmLabel: "Discard and remove",
        destructive: true,
      });
      if (!discard) return null;
      choice.force = true;
    } else if (res.cleanupFailed && !choice.skipCleanup) {
      const skip = await confirm({
        title: "The cleanup script failed",
        description: res.error || "The worktree was kept.",
        confirmLabel: "Remove anyway",
        destructive: true,
      });
      if (!skip) return null;
      choice.skipCleanup = true;
    } else {
      return res.error || "Could not remove the worktree.";
    }
  }
}
