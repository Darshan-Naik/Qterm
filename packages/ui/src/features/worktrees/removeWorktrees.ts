import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { removeWorktree } from "@/lib/removeWorktree";
import { countWorktrees, worktreeLabel, worktreeLine, type ReviewedWorktree } from "./worktreeReview";

/** Remove one, after asking. What isn't committed is asked about apart. False when it stayed. */
export async function removeOne(wt: ReviewedWorktree, onStart: () => void): Promise<boolean> {
  const label = worktreeLabel(wt);
  const ok = await confirm({
    title: `Remove worktree “${label}”?`,
    description: [
      wt.branch ? "Its folder is deleted from disk. The branch is kept." : "Its folder is deleted from disk.",
      wt.sessions ? "Sessions open in it move to the archive." : "",
    ]
      .filter(Boolean)
      .join(" "),
    items: [...(wt.keeps ?? [])],
    confirmLabel: "Remove worktree",
    destructive: true,
  });
  if (!ok) return false;
  onStart();
  const failed = await removeWorktree(wt.root, wt.path, label);
  if (failed) toast.error(failed);
  else if (failed === "") toast.success(`Removed worktree “${label}”`);
  return failed === "";
}

/** Remove several on one question. One with work in it that isn't saved or committed stays, and is named. */
export async function removeMany(list: readonly ReviewedWorktree[], onStart: () => void): Promise<void> {
  const ok = await confirm({
    title: `Remove ${countWorktrees(list.length)}?`,
    description: [
      "Their folders are deleted from disk. Branches are kept, and so is any worktree with uncommitted changes.",
      list.some((wt) => wt.sessions) ? "Sessions open in them move to the archive." : "",
    ]
      .filter(Boolean)
      .join(" "),
    items: list.map(worktreeLine),
    confirmLabel: `Remove ${countWorktrees(list.length)}`,
    destructive: true,
  });
  if (!ok) return;
  onStart();
  const kept: string[] = [];
  // One after the other: git takes one at a time in a repository anyway.
  for (const wt of list) {
    const label = worktreeLabel(wt);
    const why = await removeWorktree(wt.root, wt.path, label, { ask: false });
    if (why) kept.push(`${label}: ${why}`);
  }
  const removed = list.length - kept.length;
  if (!kept.length) toast.success(`Removed ${countWorktrees(removed)}`);
  else {
    toast.warning(removed ? `Removed ${countWorktrees(removed)}, kept ${kept.length}` : `Kept ${countWorktrees(kept.length)}`, {
      description: kept.join("\n"),
      descriptionClassName: "whitespace-pre-line",
      duration: 10_000,
    });
  }
}
