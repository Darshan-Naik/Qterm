import { useMemo, useState } from "react";
import {
  Files,
  Folder,
  FolderGit2,
  MoreHorizontal,
  ChevronRight,
  Plus,
  X,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { collectSessionIds, toggleProjectCollapsed, uiStore, useUI } from "@/store/ui";
import {
  CreateProjectGroup,
  MoveProjectToGroup,
  OpenInFinder,
  SetProjectColor,
} from "../../../wailsjs/go/main/App";
import { cn } from "@/lib/utils";
import { useGitStatus } from "@/queries";
import { GitDirtyDot, GitMenuLabel, GitToolkitPopover, GitWorktreePicker, openGitToolkitAt } from "@/features/git";
import { openFilesPanel } from "@/features/files";
import { openBrowserPanel } from "@/features/browser";
import { openAutomationsManager, openNewAutomation } from "@/features/automations";
import { createAgentChat, createTerminal, setActiveScope } from "@/lib/sessions";
import { closeProjectPanes, requestDeleteProjectSessions } from "@/lib/panes";
import { removeProjectById, renameProjectById } from "@/lib/menuActions";
import { ProjectShortcuts } from "@/lib/menuShortcuts";
import { dismissExclusiveMenus, useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { PROJECT_COLORS, projectAccent } from "@/lib/projectColors";
import { openNewBot } from "@/features/bots/BotEditorHost";
import { promptCreateTeam } from "@/features/teams/createTeam";
import { groupProjectSessions } from "./groupProjectSessions";
import { useSidebarQuery } from "./SidebarFilter";
import { sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
import { ProjectSessionList } from "./SessionTree";
import {
  PROJECT_COLOR_TICK_PX,
  PROJECT_TREE_RAIL_PX,
  SIDEBAR_PROJECT_STICKY_TOP,
  SIDEBAR_STICKY_SEAL,
} from "./sidebarLayout";

export function ProjectRow({
  id,
  name,
  path,
  color,
  groupId,
  revealAll = false,
}: {
  id: string;
  name: string;
  path: string;
  color?: string;
  groupId?: string;
  /** Group label matched the search, so every session in the project stays listed. */
  revealAll?: boolean;
}) {
  const allSessions = useUI((s) => s.sessions);
  const splitTree = useUI((s) => s.splitTree);
  const sessions = useMemo(() => allSessions.filter((s) => s.projectId === id), [allSessions, id]);
  const collapsed = useUI((s) => !!s.collapsedProjects[id]);
  // Any session in the current window layout counts as open (incl. other projects).
  const layoutIds = useMemo(() => new Set(collectSessionIds(splitTree)), [splitTree]);
  const openSessionIds = useMemo(
    () => new Set(sessions.map((s) => s.id).filter((sid) => layoutIds.has(sid))),
    [sessions, layoutIds]
  );
  // Peek stays outside the collapsible so open/pinned never animate away on collapse.
  const peekSessions = useMemo(
    () => sessions.filter((s) => openSessionIds.has(s.id) || s.pinned),
    [sessions, openSessionIds]
  );
  const peekIds = useMemo(() => new Set(peekSessions.map((s) => s.id)), [peekSessions]);
  const extraSessions = useMemo(
    () => sessions.filter((s) => !peekIds.has(s.id)),
    [sessions, peekIds]
  );
  const query = useSidebarQuery();
  const filtering = query.length > 0;
  const projectHit =
    revealAll || !filtering || textMatchesQuery(name, query) || textMatchesQuery(path, query);
  const shownSessions = useMemo(() => {
    if (!filtering || projectHit) return sessions;
    return sessions.filter((session) => sessionMatchesQuery(session, query));
  }, [filtering, projectHit, sessions, query]);
  const tree = useMemo(
    () => groupProjectSessions(filtering ? shownSessions : sessions, path),
    [filtering, shownSessions, sessions, path]
  );
  const peekTree = useMemo(() => groupProjectSessions(peekSessions, path), [peekSessions, path]);
  const extraTree = useMemo(() => groupProjectSessions(extraSessions, path), [extraSessions, path]);

  const { data: gitData } = useGitStatus(path);
  const git = gitData as { isRepo?: boolean; branch?: string; dirty?: boolean } | undefined;
  const ProjectIcon = git?.isRepo ? FolderGit2 : Folder;
  const [menuOpen, setMenuOpen] = useExclusiveMenu(`project:${id}`);
  const gitOpen = useUI((s) => s.gitPanel?.paneId === `project:${id}`);
  const projectGroups = useUI((s) => s.projectGroups);
  const rowActive = menuOpen || gitOpen;
  const [worktreeOpen, setWorktreeOpen] = useState(false);
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const accent = projectAccent(color);
  const expanded = filtering || !collapsed;
  const showTree = expanded || peekSessions.length > 0;

  if (filtering && !projectHit && shownSessions.length === 0) return null;

  const setColor = async (next: string) => {
    await SetProjectColor(id, next);
    uiStore.set({
      projects: uiStore.get().projects.map((p) => (p.id === id ? { ...p, color: next } : p)),
    });
  };

  const moveToGroup = async (nextGroupId: string) => {
    await MoveProjectToGroup(id, nextGroupId);
    uiStore.set({
      projects: uiStore.get().projects.map((p) =>
        p.id === id ? { ...p, groupId: nextGroupId || undefined } : p
      ),
    });
  };

  const onProjectMenuOpenChange = (next: boolean) => {
    setMenuOpen(next);
    if (!next) suppressTipAfterMenuClose();
  };

  return (
    <div>
      <div
        className={cn(
          "sticky z-10 -mx-3 bg-sidebar px-3",
          SIDEBAR_PROJECT_STICKY_TOP,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <ContextMenu
          onOpenChange={(open) => {
            if (open) dismissExclusiveMenus();
          }}
        >
          <ContextMenuTrigger asChild>
            <div
              className={cn(
                "group relative flex w-full min-w-0 items-center rounded-lg py-0 pr-1 hover:bg-sidebar-accent/50",
                rowActive && "bg-sidebar-accent/50"
              )}
            >
            <span
              aria-hidden
              className="pointer-events-none absolute left-0 top-1/2 z-[1] h-2.5 -translate-y-1/2 rounded-full"
              style={{ backgroundColor: accent, width: PROJECT_COLOR_TICK_PX }}
            />
            {showTree ? (
              <span
                aria-hidden
                className="pointer-events-none absolute w-px bg-sidebar-foreground/60"
                style={{
                  left: PROJECT_TREE_RAIL_PX,
                  top: "calc(50% + 5px)",
                  bottom: -1,
                }}
              />
            ) : null}
            <WithTooltip label={expanded ? "Collapse" : "Expand"} side="right">
              <button
                type="button"
                className="relative flex size-7 shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-sidebar-foreground"
                onClick={(e) => {
                  e.stopPropagation();
                  if (filtering) return;
                  toggleProjectCollapsed(id);
                }}
              >
                <ProjectIcon className="size-4 opacity-70 transition-opacity duration-200 ease-[var(--motion-ease-out)] group-hover:opacity-0" />
                <ChevronRight
                  className={cn(
                    "absolute size-4 opacity-0 transition-[transform,opacity] duration-200 ease-[var(--motion-ease-out)] group-hover:opacity-100",
                    expanded && "rotate-90"
                  )}
                />
              </button>
            </WithTooltip>
            <button
              type="button"
              className={cn(
                "flex min-w-0 flex-1 items-center rounded-lg py-1 pl-1.5 text-left text-[13px] leading-snug text-sidebar-foreground",
                "pr-1.5 group-hover:pr-16",
                rowActive && "pr-16"
              )}
              onClick={() => {
                if (!expanded) toggleProjectCollapsed(id);
                void setActiveScope(id);
              }}
              onDoubleClick={() => {
                if (!filtering) toggleProjectCollapsed(id);
              }}
            >
              <WithTooltip label={name} side="right">
                <span className="flex min-w-0 flex-1 items-center gap-1.5">
                  <span className="min-w-0 truncate font-normal">{name}</span>
                  {git?.dirty ? <GitDirtyDot /> : null}
                </span>
              </WithTooltip>
            </button>
            <div
              className={cn(
                "absolute right-1 top-1/2 z-10 flex -translate-y-1/2 items-center gap-0.5 rounded-md bg-sidebar opacity-0 group-hover:bg-sidebar-accent/50 group-hover:opacity-100",
                rowActive && "bg-sidebar-accent/50 opacity-100"
              )}
            >
              <WithTooltip label={`New session (${ProjectShortcuts.newTerminal.label})`}>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    void createAgentChat(id);
                  }}
                >
                  <Plus className="size-4" />
                </Button>
              </WithTooltip>
              <DropdownMenu modal={false} open={menuOpen} onOpenChange={onProjectMenuOpenChange}>
                <WithTooltip label="Project menu" disabled={menuOpen || suppressTip}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className={cn("size-7 shrink-0", menuOpen && "bg-accent text-foreground")}
                      onClick={(e) => e.stopPropagation()}
                      {...tipTriggerProps}
                    >
                      <MoreHorizontal className="size-4" />
                    </Button>
                  </DropdownMenuTrigger>
                </WithTooltip>
                <DropdownMenuContent
                  side="bottom"
                  align="start"
                  collisionPadding={8}
                  className="min-w-[18rem]"
                  onCloseAutoFocus={(e) => e.preventDefault()}
                >
                  <DropdownMenuItem
                    shortcut={ProjectShortcuts.newTerminal.label}
                    onClick={() => void createAgentChat(id)}
                  >
                    New session
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void createTerminal(id)}>
                    New terminal
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void promptCreateTeam(id)}>
                    New team
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openNewBot()}>
                    New bot
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openFilesPanel(id)}>
                    <Files className="size-3.5 opacity-70" />
                    Files
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openBrowserPanel(id)}>
                    Browser
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openNewAutomation(id)}>
                    New automation
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => openAutomationsManager(id)}>
                    Automations…
                  </DropdownMenuItem>
                  {git?.isRepo ? (
                    <DropdownMenuItem
                      shortcut={ProjectShortcuts.gitToolkit.label}
                      onClick={() =>
                        void openGitToolkitAt({ projectId: id, paneId: `project:${id}`, view: "main" }, null)
                      }
                    >
                      <GitMenuLabel branch={git?.branch} />
                    </DropdownMenuItem>
                  ) : null}
                  {git?.isRepo ? (
                    <DropdownMenuItem onClick={() => setWorktreeOpen(true)}>
                      New worktree terminal
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuItem
                    shortcut={ProjectShortcuts.rename.label}
                    onClick={() => void renameProjectById(id, name)}
                  >
                    Rename
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    shortcut={ProjectShortcuts.reveal.label}
                    onClick={() => void OpenInFinder(path)}
                  >
                    Reveal folder
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <div className="px-2 py-1.5">
                    <div className="mb-1.5 text-[10px] uppercase tracking-[0.08em] text-muted-foreground/60">
                      Color
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {PROJECT_COLORS.slice(0, 10).map((c) => (
                        <button
                          key={c}
                          type="button"
                          title={c}
                          className={cn(
                            "size-4 rounded-full border border-black/10 dark:border-white/10",
                            accent === c && "ring-2 ring-ring ring-offset-1 ring-offset-popover"
                          )}
                          style={{ backgroundColor: c }}
                          onClick={() => void setColor(c)}
                        />
                      ))}
                    </div>
                  </div>
                  <DropdownMenuItem
                    onClick={() => void moveToGroup("")}
                    disabled={!groupId}
                  >
                    Remove from group
                  </DropdownMenuItem>
                  {projectGroups.map((g) => (
                    <DropdownMenuItem
                      key={g.id}
                      disabled={groupId === g.id}
                      onClick={() => void moveToGroup(g.id)}
                    >
                      Move to {g.name}
                    </DropdownMenuItem>
                  ))}
                  <DropdownMenuItem
                    onClick={async () => {
                      const groupName = window.prompt("Group name", "Group");
                      if (!groupName?.trim()) return;
                      const g = await CreateProjectGroup(groupName.trim());
                      uiStore.set({
                        projectGroups: [...uiStore.get().projectGroups, g],
                      });
                      await moveToGroup(g.id);
                    }}
                  >
                    New group…
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    disabled={openSessionIds.size === 0}
                    onClick={() => void closeProjectPanes(id)}
                  >
                    <X className="size-3.5 opacity-70" />
                    Close all
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={sessions.length === 0}
                    className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                    onClick={() => void requestDeleteProjectSessions(id)}
                  >
                    <Trash2 className="size-3.5 opacity-70" />
                    Delete all
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    shortcut={ProjectShortcuts.remove.label}
                    className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                    onClick={() => void removeProjectById(id)}
                  >
                    Remove
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            {git?.isRepo ? (
              <GitToolkitPopover
                projectId={id}
                path={path}
                projectName={name}
                paneId={`project:${id}`}
                side="right"
              />
            ) : null}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-[18rem]">
            <ContextMenuItem
              shortcut={ProjectShortcuts.newTerminal.label}
              onClick={() => void createAgentChat(id)}
            >
              New session
            </ContextMenuItem>
            <ContextMenuItem onClick={() => void createTerminal(id)}>
              New terminal
            </ContextMenuItem>
            <ContextMenuItem onClick={() => void promptCreateTeam(id)}>
              New team
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewBot()}>
              New bot
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openFilesPanel(id)}>
              Files
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openBrowserPanel(id)}>
              Browser
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewAutomation(id)}>
              New automation
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openAutomationsManager(id)}>
              Automations…
            </ContextMenuItem>
            {git?.isRepo ? (
              <ContextMenuItem
                shortcut={ProjectShortcuts.gitToolkit.label}
                onClick={() =>
                  void openGitToolkitAt({ projectId: id, paneId: `project:${id}`, view: "main" }, null)
                }
              >
                <GitMenuLabel branch={git?.branch} />
              </ContextMenuItem>
            ) : null}
            {git?.isRepo ? (
              <ContextMenuItem onClick={() => setWorktreeOpen(true)}>
                New worktree terminal
              </ContextMenuItem>
            ) : null}
            <ContextMenuItem
              shortcut={ProjectShortcuts.rename.label}
              onClick={() => void renameProjectById(id, name)}
            >
              Rename
            </ContextMenuItem>
            <ContextMenuItem
              shortcut={ProjectShortcuts.reveal.label}
              onClick={() => void OpenInFinder(path)}
            >
              Reveal folder
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              disabled={openSessionIds.size === 0}
              onClick={() => void closeProjectPanes(id)}
            >
              Close all
            </ContextMenuItem>
            <ContextMenuItem
              disabled={sessions.length === 0}
              onClick={() => void requestDeleteProjectSessions(id)}
            >
              Delete all
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              shortcut={ProjectShortcuts.remove.label}
              onClick={() => void removeProjectById(id)}
            >
              Remove project
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      </div>
      {/* Peek only when collapsed — when expanded keep worktree + sub-session shape. */}
      {!expanded && peekSessions.length > 0 ? (
        <ProjectSessionList
          roots={peekTree.roots}
          worktrees={peekTree.worktrees}
          openIds={openSessionIds}
          accent={accent}
        />
      ) : null}
      {expanded && shownSessions.length === 0 ? (
        <ProjectSessionList
          roots={[]}
          worktrees={[]}
          openIds={openSessionIds}
          accent={accent}
          trailing={
            <button
              type="button"
              className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-1 py-0.5 text-left text-[13px] leading-snug text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
              onClick={() => void createAgentChat(id)}
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                <Plus className="size-4 opacity-60" />
              </span>
              <span>New session</span>
            </button>
          }
        />
      ) : null}
      {(expanded ? shownSessions.length > 0 : extraSessions.length > 0) ? (
        <Collapsible open={expanded}>
          <CollapsibleContent>
            <ProjectSessionList
              roots={expanded ? tree.roots : extraTree.roots}
              worktrees={expanded ? tree.worktrees : extraTree.worktrees}
              openIds={openSessionIds}
              accent={accent}
            />
          </CollapsibleContent>
        </Collapsible>
      ) : null}
      {git?.isRepo ? (
        <GitWorktreePicker
          open={worktreeOpen}
          onOpenChange={setWorktreeOpen}
          projectId={id}
          path={path}
        />
      ) : null}
    </div>
  );
}
