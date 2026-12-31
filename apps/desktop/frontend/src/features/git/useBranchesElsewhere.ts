import { useMemo } from "react";
import { goToProject, goToWorktree } from "@/lib/goToProject";
import { useGitWorktrees } from "@/queries";
import { asWorktrees } from "./types";

/**
 * Branches another checkout of the repository is on. Git won't have one checked
 * out twice, so picking it goes to that checkout instead of failing.
 */
export function useBranchesElsewhere(projectId: string, path: string, current: string, enabled: boolean) {
  const { data } = useGitWorktrees(path, enabled);
  const byBranch = useMemo(
    () =>
      new Map(
        asWorktrees(data)
          .filter((tree) => tree.path !== path && tree.branch !== current && !tree.prunable && !tree.bare)
          .map((tree) => [tree.branch, tree])
      ),
    [data, path, current]
  );
  return {
    /** What to call the checkout a branch is on, null when it is on none. */
    placeOf: (branch: string): string | null => {
      const tree = byBranch.get(branch);
      return tree ? (tree.main ? "project folder" : "worktree") : null;
    },
    /** False when there is nowhere to go: the branch is free to switch to. */
    goThere: (branch: string): boolean => {
      const tree = byBranch.get(branch);
      if (!tree || !projectId) return false;
      void (tree.main ? goToProject(projectId) : goToWorktree(projectId, tree.path));
      return true;
    },
  };
}
