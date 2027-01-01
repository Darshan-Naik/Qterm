import { useMemo } from "react";
import { ChevronRight, GitBranch, Plus, Terminal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { GitDirtyDot } from "@/features/git";
import { MachineAwayMenuItems } from "@/features/machines";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { checkoutId, checkoutInFront } from "@/lib/checkout";
import { confirm } from "@/lib/confirm";
import { goToWorktree, pickWorktree } from "@/lib/goToProject";
import { machineOfPath } from "@/lib/machineNames";
import { useAwayMachine } from "@/lib/machines";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { removeWorktree as deleteWorktree } from "@/lib/removeWorktree";
import { createAgentChat, createTerminal, setActiveScope } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { collectNodeIds, type WorktreeBucket } from "./groupProjectSessions";
import { toggleFolded, useIsFolded, worktreeFoldKey } from "./foldState";
import { ROLLUP_LABEL, animForStatus, rollupStatus } from "./sidebarStatus";
import { glideSidebar } from "./glideSidebar";
import { NewSessionWithSubmenu } from "./NewSessionWithSubmenu";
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
  /** Project accent; lines, mark and orb wear it. */
  color: string;
  openIds: ReadonlySet<string>;
}) {
  const { data } = useGitStatus(worktree.cwd);
  const git = data as { branch?: string; dirty?: boolean } | undefined;
  const away = useAwayMachine(machineOfPath(worktree.cwd));
  const label = git?.branch || worktree.label;
  const foldKey = worktreeFoldKey(worktree.cwd);
  const folded = useIsFolded(foldKey);
  const ids = useMemo(() => collectNodeIds(worktree.roots), [worktree.roots]);
  const status = useUI((s) => rollupStatus(s.paneAnimations, ids, s.sessionStates));
  const active = useUI((s) => !!projectId && worktree.linked && checkoutInFront(s) === checkoutId(projectId, worktree.cwd));
  const line = treeLineColor(color);
  const spine = worktreeSpine(index, count);
  const hasSessions = worktree.roots.length > 0;

  const removeWorktree = async () => {
    if (!projectPath) return;
    const ok = await confirm({
      title: `Remove worktree “${label}”?`,
      description: "The worktree directory is deleted from disk. The branch itself is kept.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    const failed = await deleteWorktree(projectPath, worktree.cwd, label);
    if (failed) toast.error(failed);
    else if (failed === "") toast.success(`Removed worktree “${label}”`);
  };

  return (
    <div className="relative pl-2">
      <span
        aria-hidden
        className="pointer-events-none absolute border-l"
        style={{ ...spine, height: spine.height && `calc(${spine.height}px + var(--row-grow, 0px))`, borderColor: line }}
      />
      <span
        aria-hidden
        className="pointer-events-none absolute border-t"
        style={{
          left: TREE_SPINE_LEFT,
          top: `calc(${TREE_ELBOW_TOP - 0.5}px + var(--row-grow, 0px))`,
          width: TREE_ELBOW_WIDTH,
          borderColor: line,
        }}
      />
      <ContextMenu
        onOpenChange={(open) => {
          if (open) dismissExclusiveMenus();
        }}
      >
        <ContextMenuTrigger asChild>
          <div
            className={cn(
              "group/wt relative flex h-8 pointer-coarse:h-10 w-full min-w-0 items-center rounded-md transition-colors",
              active ? "bg-muted/40" : "hover:bg-hover"
            )}
            {...vtKey(`wt-${worktree.cwd}`)}
          >
            <button
              type="button"
              aria-current={active || undefined}
              aria-expanded={hasSessions ? !folded : undefined}
              aria-label={
                hasSessions ? (folded ? `Expand ${label}` : `Collapse ${label}`) : label
              }
              data-nav-row=""
              className={cn("flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 pl-2 pr-1 text-left", NAV_ROW_FOCUS)}
              onClick={() => {
                if (hasSessions) glideSidebar(() => toggleFolded(foldKey));
                if (!projectId) return;
                if (!worktree.linked) void setActiveScope(projectId);
                else if (hasSessions) void pickWorktree(projectId, worktree.cwd);
                else void goToWorktree(projectId, worktree.cwd);
              }}
            >
              <span className="relative flex size-[18px] shrink-0 items-center justify-center">
                <span
                  className={cn(
                    "flex items-center justify-center transition-opacity",
                    hasSessions && "group-hover/wt:opacity-0"
                  )}
                >
                  {status ? (
                    <AgentStatusOrb state={animForStatus(status)} failed={status === "failed"} size={18} color={color} />
                  ) : (
                    <GitBranch className="size-3.5" strokeWidth={2.25} style={{ color }} aria-hidden />
                  )}
                </span>
                {hasSessions ? (
                  <ChevronRight
                    aria-hidden
                    className={cn(
                      "absolute size-3.5 text-muted-foreground opacity-0 transition-[rotate,opacity] duration-(--motion-quick) ease-snappy group-hover/wt:opacity-100",
                      !folded && "rotate-90"
                    )}
                  />
                ) : null}
              </span>
              <WithTooltip
                label={status ? `${worktree.cwd} · ${ROLLUP_LABEL[status]}` : worktree.cwd}
                side="right"
              >
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate text-sm leading-tight group-hover/wt:text-foreground",
                    active ? "font-medium text-foreground" : "text-foreground/80"
                  )}
                >
                  {label}
                </span>
              </WithTooltip>
              {git?.dirty ? <GitDirtyDot /> : null}
            </button>

            {projectId && !away ? (
              <WithTooltip label="New session">
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={`New session in ${label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    void createAgentChat(projectId, { cwd: worktree.cwd });
                  }}
                  className="mr-1 flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/wt:opacity-100 focus-visible:opacity-100 pointer-coarse:size-10 pointer-coarse:opacity-100"
                >
                  <Plus className="size-3" />
                </button>
              </WithTooltip>
            ) : null}
          </div>
        </ContextMenuTrigger>

        {away ? (
          <ContextMenuContent className="min-w-[13rem]">
            <MachineAwayMenuItems machine={away} />
          </ContextMenuContent>
        ) : projectId ? (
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
                  tone="danger"
                  onClick={() => void removeWorktree()}
                >
                  <Trash2 className="size-3.5 opacity-70" />
                  Remove worktree
                </ContextMenuItem>
              </>
            ) : null}
          </ContextMenuContent>
        ) : null}
      </ContextMenu>

      {hasSessions && !folded ? (
        <div className="pl-4">
          <SessionTree roots={worktree.roots} openIds={openIds} />
        </div>
      ) : null}
    </div>
  );
}
