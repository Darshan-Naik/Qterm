import { useMemo } from "react";
import { ChevronRight, GitBranch } from "lucide-react";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { WithTooltip } from "@/components/ui/tooltip";
import { GitDirtyDot } from "@/features/git";
import { useGitStatus } from "@/queries";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { collectNodeIds, type WorktreeBucket } from "./groupProjectSessions";
import { toggleFolded, useIsFolded, worktreeFoldKey } from "./foldState";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";
import { SessionTree } from "./SessionTree";
import {
  TREE_ELBOW_TOP,
  TREE_ELBOW_WIDTH,
  TREE_SPINE_LEFT,
  treeLineColor,
  worktreeSpine,
} from "./treeGeometry";

/** One worktree under its project: a connector, a branch header and its sessions. */
export function WorktreeGroup({
  worktree,
  index,
  count,
  color,
  openIds,
}: {
  worktree: WorktreeBucket;
  /** Position among the project's worktrees, for where the spine stops. */
  index: number;
  count: number;
  /** Project accent; lines, mark and orb wear it. */
  color: string;
  openIds: Set<string>;
}) {
  const { data } = useGitStatus(worktree.cwd);
  const git = data as { branch?: string; dirty?: boolean } | undefined;
  const label = git?.branch || worktree.label;
  const foldKey = worktreeFoldKey(worktree.cwd);
  const folded = useIsFolded(foldKey);
  const ids = useMemo(() => collectNodeIds(worktree.roots), [worktree.roots]);
  const status = useUI((s) => rollupStatus(s.paneAnimations, ids));
  const line = treeLineColor(color);
  const spine = worktreeSpine(index, count);

  return (
    <div className="relative pl-2">
      <span
        aria-hidden
        className="pointer-events-none absolute border-l"
        style={{ ...spine, borderColor: line }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute border-t"
        style={{ left: TREE_SPINE_LEFT, top: TREE_ELBOW_TOP, width: TREE_ELBOW_WIDTH, borderColor: line }}
      />
      <button
        type="button"
        aria-expanded={!folded}
        aria-label={folded ? `Expand ${label}` : `Collapse ${label}`}
        className="group/wt flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md pl-2 pr-1.5 text-left transition-colors hover:bg-sidebar-accent/45"
        onClick={() => toggleFolded(foldKey)}
      >
        <span className="relative flex size-4 shrink-0 items-center justify-center">
          <span className="flex items-center justify-center transition-opacity duration-150 group-hover/wt:opacity-0">
            {status ? (
              <AgentStatusOrb state={animForStatus(status)} size={16} color={color} />
            ) : (
              <GitBranch className="size-3.5" strokeWidth={2.25} style={{ color }} aria-hidden />
            )}
          </span>
          <ChevronRight
            aria-hidden
            className={cn(
              "absolute size-3.5 text-muted-foreground opacity-0 transition-[transform,opacity] duration-150 group-hover/wt:opacity-100",
              !folded && "rotate-90"
            )}
          />
        </span>
        <WithTooltip label={status ? `${worktree.cwd} · ${ROLLUP_LABEL[status]}` : worktree.cwd} side="right">
          <span className="min-w-0 flex-1 truncate text-[12.5px] leading-tight text-sidebar-foreground/80 group-hover/wt:text-sidebar-foreground">
            {label}
          </span>
        </WithTooltip>
        {git?.dirty ? <GitDirtyDot /> : null}
      </button>
      <Collapsible open={!folded}>
        <CollapsibleContent>
          <div className="pl-4">
            <SessionTree roots={worktree.roots} openIds={openIds} />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
