import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { ProjectSessionTree } from "./groupProjectSessions";
import { SessionTree } from "./SessionTree";
import { WorktreeGroup } from "./WorktreeGroup";
import { TREE_LINE_CLASS, TREE_SPINE_LEFT } from "./treeGeometry";

/**
 * A project's block under its row: its own orchestrators and sessions, then each
 * worktree, on one light connector. Project color stays on the tick.
 */
export function ProjectChildren({
  projectId,
  projectPath,
  tree,
  openIds,
  color,
  orchestrators,
}: {
  projectId?: string;
  projectPath?: string;
  tree: ProjectSessionTree;
  openIds: Set<string>;
  color: string;
  orchestrators?: ReactNode;
}) {
  const worktrees = tree.worktrees;
  const showTrunk = tree.roots.length > 0 || !!orchestrators;
  return (
    <div className="pl-4">
      <div className="relative">
        {/* Light spine under the project tick, through orchestrators and sessions.
            It runs into the worktrees, or stops at the last session. */}
        {showTrunk ? (
          <span
            aria-hidden
            className={cn("pointer-events-none absolute top-0 w-px", TREE_LINE_CLASS)}
            style={{ left: TREE_SPINE_LEFT, bottom: worktrees.length > 0 ? 0 : 16 }}
          />
        ) : null}
        {orchestrators}
        <SessionTree roots={tree.roots} openIds={openIds} railLeft={TREE_SPINE_LEFT} />
      </div>
      {worktrees.map((wt, index) => (
        <WorktreeGroup
          key={wt.cwd}
          projectId={projectId}
          projectPath={projectPath}
          worktree={wt}
          index={index}
          count={worktrees.length}
          color={color}
          openIds={openIds}
        />
      ))}
    </div>
  );
}
