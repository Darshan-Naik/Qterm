import { confirm } from "@/lib/confirm";
import { resolveFileTabAbsPath } from "@/features/files/open";
import { confirmDiscardUnsaved } from "@/features/files/unsaved";
import { splitCheckoutId } from "@/lib/checkout";
import { detachTab } from "@/lib/panes";
import { parseFileTab, parsePanelTab } from "@/lib/panelTabs";
import { invalidateGit } from "@/queries";
import { collectSessionIds, uiStore } from "@/store/ui";
import { RemoveWorktree } from "../../wailsjs/go/main/App";

/** Open files, diffs, reviews and pull requests of a worktree. */
function tabsIn(worktree: string): string[] {
  return collectSessionIds(uiStore.get().splitTree).filter((id) => parsePanelTab(id)?.repoPath === worktree);
}

/**
 * Delete a worktree, asking again before anything the user would lose: work
 * that isn't committed, or a cleanup script that failed. The first question,
 * whether to delete it at all, is the caller's.
 *
 * Returns "" once it is gone, null when the user backed out, else what went
 * wrong.
 */
export async function removeWorktree(repoPath: string, worktreePath: string, label: string): Promise<string | null> {
  // Files of its open in tabs may hold edits that aren't saved.
  const tabs = tabsIn(worktreePath);
  if (!(await confirmDiscardUnsaved(tabs.flatMap((id) => parseFileTab(id) ?? []).map(resolveFileTabAbsPath)))) return null;
  const choice = { force: false, skipCleanup: false };
  for (;;) {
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
      void detachTab(...tabsIn(worktreePath));
      return "";
    }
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
