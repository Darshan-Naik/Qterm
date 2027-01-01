import { useState } from "react";
import { FolderTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { errorMessage } from "@/lib/errorMessage";
import { refreshWorktreeReview, useWorktreeReview } from "./useWorktreeReview";
import { WorktreeList } from "./WorktreeList";
import { WorktreeRules } from "./WorktreeRules";

/** Settings › Worktrees. */
export function WorktreesPage() {
  const { data: worktrees, error } = useWorktreeReview();
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());

  return (
    <>
      <WorktreeRules worktrees={worktrees} onShow={(paths) => setPicked(new Set(paths))} />
      {worktrees?.length ? (
        <WorktreeList worktrees={worktrees} picked={picked} onPick={setPicked} />
      ) : worktrees ? (
        <EmptyState
          look="compact"
          icon={FolderTree}
          title="No worktrees"
          description="When a session works on a branch of its own, its worktree is listed here until you remove it."
        />
      ) : error ? (
        <div className="flex items-center justify-between gap-3 px-1 text-xs">
          <p className="text-destructive">{errorMessage(error, "Couldn’t read the worktrees.")}</p>
          <Button variant="outline" size="sm" onClick={() => void refreshWorktreeReview()}>
            Retry
          </Button>
        </div>
      ) : (
        <DelayedLoading label="Looking through the worktrees…" />
      )}
    </>
  );
}
