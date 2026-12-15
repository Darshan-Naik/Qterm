import { useMemo } from "react";
import { ChevronRight, GitBranch, Plus, Terminal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { GitDirtyDot } from "@/features/git";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { confirm } from "@/lib/confirm";
import { createAgentChat, createTerminal } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { invalidateGit, useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { GitRemoveWorktreeWithCleanup } from "../../../wailsjs/go/main/App";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { collectNodeIds, type WorktreeBucket } from "./groupProjectSessions";
import { toggleFolded, useIsFolded, worktreeFoldKey } from "./foldState";
import { ProjectColorTick } from "./ProjectColorTick";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";
import { NewSessionWithSubmenu } from "./NewSessionWithSubmenu";
import { SessionTree } from "./SessionTree";
import {
  TREE_ELBOW_TOP,
  TREE_ELBOW_WIDTH,
  TREE_LINE_CLASS,
  TREE_SPINE_LEFT,
  worktreeSpine,
} from "./treeGeometry";

/** One worktree under its project: a connector, a branch header and its sessions. */
export function WorktreeGroup({
  projectId,
  projectPath,
  worktree,
  index,
  count,
  color,
  openIds,
}: {
  projectId?: string;
  projectPath?: string;
  worktree: WorktreeBucket;
  /** Position among the project's worktrees, for where the spine stops. */
  index: number;
  count: number;
  /** Project accent. The tick and a live orb wear it. The connector stays light. */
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
  const cleanupScript = useUI((s) =>
    projectId ? s.projects.find((p) => p.id === projectId)?.worktreeCleanup ?? "" : ""
  );
  const hasSessions = worktree.roots.length > 0;
  const spine = worktreeSpine(index, count, hasSessions && !folded);

  const removeWorktree = async () => {
    if (!projectPath) return;
    const ok = await confirm({
      title: `Remove worktree “${label}”?`,
      description: "The worktree directory is deleted from disk. The branch itself is kept.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      const res = await GitRemoveWorktreeWithCleanup(projectPath, worktree.cwd, false, cleanupScript);
      if (res?.ok) {
        invalidateGit(projectPath);
        invalidateGit(worktree.cwd);
        toast.success(`Removed worktree “${label}”`);
        return;
      }
      const force = await confirm({
        title: `“${label}” has local changes`,
        description: "Force-removing discards uncommitted files in this worktree.",
        confirmLabel: "Discard and remove",
        destructive: true,
      });
      if (!force) return;
      const retry = await GitRemoveWorktreeWithCleanup(projectPath, worktree.cwd, true, cleanupScript);
      if (retry?.ok) {
        invalidateGit(projectPath);
        invalidateGit(worktree.cwd);
        toast.success(`Removed worktree “${label}”`);
      } else {
        toast.error(retry?.stderr || "Could not remove worktree");
      }
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not remove worktree"));
    }
  };

  return (
    <div className="relative pl-2">
      <span
        aria-hidden
        className={cn("pointer-events-none absolute w-px", TREE_LINE_CLASS)}
        style={spine}
      />
      <span
        aria-hidden
        className={cn("pointer-events-none absolute h-px", TREE_LINE_CLASS)}
        style={{
          left: TREE_SPINE_LEFT,
          top: TREE_ELBOW_TOP - 0.5,
          width: TREE_ELBOW_WIDTH,
        }}
      />
      <ContextMenu
        onOpenChange={(open) => {
          if (open) dismissExclusiveMenus();
        }}
      >
        <ContextMenuTrigger asChild>
          <div className="group/wt relative flex h-8 w-full min-w-0 items-center rounded-md transition-colors hover:bg-muted/40">
            <button
              type="button"
              aria-expanded={hasSessions ? !folded : undefined}
              aria-label={
                hasSessions ? (folded ? `Expand ${label}` : `Collapse ${label}`) : label
              }
              className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-2 pr-1 text-left"
              onClick={() => {
                if (hasSessions) toggleFolded(foldKey);
                else if (projectId) void createAgentChat(projectId, { cwd: worktree.cwd });
              }}
            >
              <span className="relative flex size-[18px] shrink-0 items-center justify-center">
                <span
                  className={cn(
                    "flex items-center justify-center transition-opacity duration-200",
                    hasSessions && "group-hover/wt:opacity-0"
                  )}
                >
                  {status ? (
                    <AgentStatusOrb state={animForStatus(status)} size={18} color={color} />
                  ) : (
                    <ProjectColorTick color={color} />
                  )}
                </span>
                {hasSessions ? (
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "absolute size-3.5 text-muted-foreground opacity-0 transition-[transform,opacity] duration-200 group-hover/wt:opacity-100",
                      !folded && "rotate-90"
                    )}
                  />
                ) : null}
              </span>
              <GitBranch className="size-3.5 shrink-0 text-muted-foreground" strokeWidth={2.25} aria-hidden />
              <WithTooltip
                label={status ? `${worktree.cwd} · ${ROLLUP_LABEL[status]}` : worktree.cwd}
                side="right"
              >
                <span className="min-w-0 flex-1 truncate text-[13.5px] leading-tight text-foreground/80 group-hover/wt:text-foreground">
                  {label}
                </span>
              </WithTooltip>
              {git?.dirty ? <GitDirtyDot /> : null}
            </button>

            {projectId ? (
              <WithTooltip label="New session">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`New session in ${label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void createAgentChat(projectId, { cwd: worktree.cwd });
                  }}
                  className="mr-1 flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/wt:opacity-100 focus-visible:opacity-100"
                >
                  <Plus className="size-3" />
                </button>
              </WithTooltip>
            ) : null}
          </div>
        </ContextMenuTrigger>

        {projectId ? (
          <ContextMenuContent className="min-w-[13rem]">
            <ContextMenuItem onClick={() => void createAgentChat(projectId, { cwd: worktree.cwd })}>
              <Plus className="size-3.5 opacity-70" />
              New session
            </ContextMenuItem>
            <NewSessionWithSubmenu projectId={projectId} cwd={worktree.cwd} />
            <ContextMenuItem onClick={() => void createTerminal(projectId, undefined, worktree.cwd)}>
              <Terminal className="size-3.5 opacity-70" />
              New terminal
            </ContextMenuItem>
            {projectPath ? (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onClick={() => void removeWorktree()}
                >
                  <Trash2 className="size-3.5 opacity-70" />
                  Remove worktree…
                </ContextMenuItem>
              </>
            ) : null}
          </ContextMenuContent>
        ) : null}
      </ContextMenu>

      {hasSessions ? (
        <Collapsible open={!folded}>
          <CollapsibleContent>
            <div className="pl-4">
              <SessionTree roots={worktree.roots} openIds={openIds} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
