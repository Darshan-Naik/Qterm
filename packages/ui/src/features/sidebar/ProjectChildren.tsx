import type { ReactNode } from "react";
import { vtKey } from "@/lib/viewTransition";
import type { ProjectSessionTree } from "./groupProjectSessions";
import { SessionTree } from "./SessionTree";
import { WorktreeGroup } from "./WorktreeGroup";
import { TREE_SPINE_LEFT, treeLineColor } from "./treeGeometry";

/**
 * A project's block under its row: its own orchestrators and sessions, then each
 * worktree joined to the project by a spine in the project colour.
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
  openIds: ReadonlySet<string>;
  color: string;
  orchestrators?: ReactNode;
}) {
  const worktrees = tree.worktrees;
  return (
    <div className="pl-4">
      <div className="relative">
        {/* The spine starts under the project mark and runs past its own
            sessions down to the worktrees. */}
        {worktrees.length > 0 ? (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 border-l"
            style={{ left: TREE_SPINE_LEFT, borderColor: treeLineColor(color) }}
            {...vtKey(`spine-${projectId}`)}
          />
        ) : null}
        {orchestrators}
        <SessionTree roots={tree.roots} openIds={openIds} />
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
