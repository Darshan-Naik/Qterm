import { useMemo, useState } from "react";
import {
  Check,
  ChevronRight,
  Clock,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Home,
  Layers,
  MoreHorizontal,
  Network,
  Palette,
  Pencil,
  Plus,
  Terminal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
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
import { formatTime } from "@/lib/formatTime";
import { useAgentCLIs, useGitStatus, useGitWorktrees } from "@/queries";
import { GitDirtyDot, GitToolkitPopover, GitWorktreePicker } from "@/features/git";
import { asWorktrees } from "@/features/git/types";
import { openNewAutomation } from "@/features/automations";
import {
  TeamRow,
  collectTeamSessionIds,
  openNewTeam,
  useTeamsData,
} from "@/features/teams";
import { createAgentChat, createTerminal, isUnbound, setActiveScope } from "@/lib/sessions";
import { requestDeleteProjectSessions } from "@/lib/panes";
import { addProjectFolder, removeProjectById, renameProjectById } from "@/lib/menuActions";
import { ProjectShortcuts } from "@/lib/menuShortcuts";
import { dismissExclusiveMenus, useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { useMenuTooltipGate } from "@/hooks/useMenuTooltipGate";
import { PROJECT_COLORS, projectAccent } from "@/lib/projectColors";
import { AgentIcon } from "./AgentIcon";
import { collectNodeIds, groupProjectSessions } from "./groupProjectSessions";
import { useSidebarNow, useSidebarQuery } from "./SidebarFilter";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { ROLLUP_LABEL, animForStatus, formatAge, latestActivity, rollupStatus } from "./sidebarStatus";
import { useSlidingHighlight } from "./useSlidingHighlight";
import {
  isProjectDragClick,
  startProjectDrag,
  useProjectDragging,
  useProjectDropMark,
} from "./projectDrag";
import { sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
import { ProjectChildren } from "./ProjectChildren";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { useBotOwnSessionIds } from "./SessionLocks";
import { SIDEBAR_PROJECT_STICKY_TOP, SIDEBAR_STICKY_SEAL } from "./sidebarLayout";

type CLIEntry = {
  id: string;
  name: string;
  installed?: boolean;
  available?: boolean;
};

export function ProjectRow({
  id,
  name,
  path,
  color,
  groupId,
  isHome = false,
  revealAll = false,
}: {
  id: string;
  name: string;
  path: string;
  color?: string;
  groupId?: string;
  /** Built-in Home project pinned at the top for root sessions. */
  isHome?: boolean;
  /** Group label matched the search, so every session in the project stays listed. */
  revealAll?: boolean;
}) {
  const allSessions = useUI((s) => s.sessions);
  const layoutKey = useUI((s) => collectSessionIds(s.splitTree).join("\0"));
  const { teams, roles, clis: teamClis } = useTeamsData();
  const { data: agentClisData } = useAgentCLIs();
  const botOwnSessionIds = useBotOwnSessionIds();

  const launchableClis = useMemo(() => {
    const list = (agentClisData as CLIEntry[] | undefined) || [];
    return list.filter((c) => c.id !== "plain" && (c.installed || c.available));
  }, [agentClisData]);

  const projectTeams = useMemo(
    () => teams.filter((t) => (isHome ? isUnbound(t.projectId || "") : t.projectId === id)),
    [teams, id, isHome]
  );
  const teamSessionIds = useMemo(() => collectTeamSessionIds(projectTeams), [projectTeams]);

  // Plain sessions exclude team sessions (and bot own chats for Home) so nothing is duplicated.
  const sessions = useMemo(
    () =>
      allSessions.filter((s) => {
        if (teamSessionIds.has(s.id)) return false;
        if (isHome) return isUnbound(s.projectId) && !botOwnSessionIds.has(s.id);
        return s.projectId === id;
      }),
    [allSessions, id, isHome, teamSessionIds, botOwnSessionIds]
  );

  const collapsed = useUI((s) => !!s.collapsedProjects[id]);
  const layoutIds = useMemo(() => new Set(layoutKey ? layoutKey.split("\0") : []), [layoutKey]);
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
  const shownTeams = useMemo(() => {
    if (!filtering || projectHit) return projectTeams;
    return projectTeams.filter(
      (t) =>
        textMatchesQuery(t.title, query) ||
        t.members.some((m) => textMatchesQuery(m.name || m.role, query))
    );
  }, [filtering, projectHit, projectTeams, query]);

  const { data: gitData } = useGitStatus(isHome ? undefined : path);
  const git = isHome
    ? undefined
    : (gitData as { isRepo?: boolean; branch?: string; dirty?: boolean } | undefined);
  const expanded = filtering || !collapsed;
  const { data: worktreesData } = useGitWorktrees(path, !isHome && !!git?.isRepo && expanded);
  const linkedWorktrees = useMemo(() => {
    if (isHome || (filtering && !projectHit)) return [];
    return asWorktrees(worktreesData)
      .filter((w) => !w.main && !!w.path)
      .map((w) => ({ path: w.path, branch: w.branch }));
  }, [isHome, filtering, projectHit, worktreesData]);

  const tree = useMemo(
    () => groupProjectSessions(filtering ? shownSessions : sessions, path, linkedWorktrees),
    [filtering, shownSessions, sessions, path, linkedWorktrees]
  );
  const peekTree = useMemo(() => groupProjectSessions(peekSessions, path), [peekSessions, path]);
  const extraTree = useMemo(
    () => groupProjectSessions(extraSessions, path, linkedWorktrees),
    [extraSessions, path, linkedWorktrees]
  );

  const [menuOpen, setMenuOpen] = useExclusiveMenu(`project:${id}`);
  const gitOpen = useUI((s) => s.gitPanel?.paneId === `project:${id}`);
  const projectGroups = useUI((s) => s.projectGroups);
  const rowActive = menuOpen || gitOpen;
  const [worktreeOpen, setWorktreeOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const { suppressTip, suppressTipAfterMenuClose, tipTriggerProps } = useMenuTooltipGate();
  const accent = projectAccent(color);
  const active = useUI((s) => s.activeScope === id);
  const highlightRef = useSlidingHighlight<HTMLSpanElement>(active);
  // Open, the row speaks for its own sessions (worktrees have their own
  // headers); folded, it rolls them all up.
  const ownIds = useMemo(() => collectNodeIds(groupProjectSessions(sessions, path).roots), [sessions, path]);
  const allIds = useMemo(() => sessions.map((s) => s.id), [sessions]);
  const statusIds = expanded ? ownIds : allIds;
  const status = useUI((s) => rollupStatus(s.paneAnimations, statusIds));
  const lastActive = useUI((s) => latestActivity(sessions, s.sessionActivityAt));
  const sidebarNow = useSidebarNow();
  const rawDropMark = useProjectDropMark(id);
  const rawDragging = useProjectDragging(id);
  const dropMark = isHome ? null : rawDropMark;
  const dragging = isHome ? false : rawDragging;

  if (filtering && !projectHit && shownSessions.length === 0 && shownTeams.length === 0) return null;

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

  const totalPlainOrTeam = shownSessions.length + shownTeams.length + tree.worktrees.length;
  const hasAnySessions = sessions.length > 0;

  const colorSwatches = (
    <div className="p-2">
      <div className="grid grid-cols-5 gap-1">
        {PROJECT_COLORS.map((swatch) => {
          const selected = swatch.toLowerCase() === accent.toLowerCase();
          return (
            <button
              key={swatch}
              type="button"
              aria-label={`Set color ${swatch}`}
              aria-pressed={selected}
              className="flex size-6 cursor-pointer items-center justify-center rounded-md transition-transform hover:scale-105"
              style={{ backgroundColor: swatch }}
              onClick={() => void setColor(swatch)}
            >
              {selected ? <Check className="size-3.5 text-white drop-shadow-xs" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={cn("min-w-0", expanded && "pb-1")}>
      <div
        className={cn(
          "sticky z-10 -mx-2 bg-sidebar px-2",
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
                "group relative flex h-8 w-full min-w-0 items-center gap-2 rounded-md pl-2 pr-1 transition-colors",
                !active && "hover:bg-muted/40",
                rowActive && !active && "bg-muted/40",
                dragging && "opacity-50"
              )}
              data-project-row={isHome ? undefined : id}
              onPointerDown={(e) => {
                if (!filtering && !isHome) startProjectDrag(e, id);
              }}
            >
              {dropMark ? (
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute inset-x-1 z-20 h-0.5 rounded-full bg-primary",
                    dropMark === "before" ? "-top-px" : "-bottom-px"
                  )}
                />
              ) : null}
              <span
                ref={highlightRef}
                aria-hidden
                className={cn(
                  "pointer-events-none absolute inset-0 rounded-md bg-muted/70 transition-transform duration-200 ease-out",
                  active ? "opacity-100" : "opacity-0"
                )}
              />
              <WithTooltip
                label={status ? `${ROLLUP_LABEL[status]} · ${expanded ? "Collapse" : "Expand"}` : expanded ? "Collapse" : "Expand"}
                side="right"
              >
                <button
                  type="button"
                  aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`}
                  className="relative flex size-[18px] shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (filtering || isProjectDragClick()) return;
                    toggleProjectCollapsed(id);
                  }}
                >
                  {/* At rest the colour swatch; while any session is live, one orb
                      for the loudest state, in the project colour. */}
                  <span className="flex items-center justify-center transition-opacity duration-200 group-hover:opacity-0">
                    {status ? (
                      <AgentStatusOrb
                        state={animForStatus(status)}
                        size={18}
                        color={isHome ? undefined : accent}
                      />
                    ) : isHome ? (
                      <Home className="size-4 text-muted-foreground" aria-hidden />
                    ) : (
                      <span aria-hidden className="size-3 rounded-[4px]" style={{ backgroundColor: accent }} />
                    )}
                  </span>
                  <ChevronRight
                    className={cn(
                      "absolute size-3.5 opacity-0 transition-[transform,opacity] duration-200 group-hover:opacity-100",
                      expanded && "rotate-90"
                    )}
                  />
                </button>
              </WithTooltip>
              <button
                type="button"
                className={cn(
                  "relative flex min-w-0 flex-1 items-center rounded-md py-1 pr-1 text-left text-[13.5px] leading-tight",
                  active ? "font-medium text-foreground" : "text-foreground/80",
                  "group-hover:[mask-image:linear-gradient(to_left,transparent_44px,black_68px)]",
                  rowActive && "[mask-image:linear-gradient(to_left,transparent_44px,black_68px)]"
                )}
                onClick={() => {
                  if (isProjectDragClick()) return;
                  if (!expanded) toggleProjectCollapsed(id);
                  void setActiveScope(id);
                }}
                onDoubleClick={() => {
                  if (!filtering) toggleProjectCollapsed(id);
                }}
              >
                <WithTooltip label={name} side="right">
                  <span className="flex min-w-0 flex-1 items-center gap-1.5">
                    <span className="min-w-0 truncate">{name}</span>
                    {git?.dirty ? <GitDirtyDot /> : null}
                    {/* The orb already says something is happening now. */}
                    {lastActive && !status ? (
                      <span
                        className="ml-auto shrink-0 pl-1 text-[10.5px] font-normal tabular-nums text-muted-foreground/40"
                        title={`Last active ${formatTime(lastActive, sidebarNow)}`}
                      >
                        {formatAge(lastActive, sidebarNow)}
                      </span>
                    ) : null}
                  </span>
                </WithTooltip>
              </button>
              <div
                data-no-project-drag
                className={cn(
                  "absolute right-1 top-1/2 z-10 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity delay-150 duration-200 ease-out group-hover:opacity-100 group-focus-within:opacity-100",
                  rowActive && "opacity-100"
                )}
              >
                <WithTooltip label={`New session (${ProjectShortcuts.newTerminal.label})`}>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-6 shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5"
                    onClick={(e) => {
                      e.stopPropagation();
                      void createAgentChat(id);
                    }}
                  >
                    <Plus className="size-3.5" />
                  </Button>
                </WithTooltip>
                <DropdownMenu modal={false} open={menuOpen} onOpenChange={onProjectMenuOpenChange}>
                  <WithTooltip label="Project menu" disabled={menuOpen || suppressTip}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className={cn(
                          "size-6 shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-3.5",
                          menuOpen && "bg-accent text-foreground"
                        )}
                        onClick={(e) => e.stopPropagation()}
                        {...tipTriggerProps}
                      >
                        <MoreHorizontal className="size-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                  </WithTooltip>
                  <DropdownMenuContent
                    align="start"
                    side="right"
                    className="min-w-[13.5rem]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DropdownMenuItem
                      shortcut={ProjectShortcuts.newTerminal.label}
                      onClick={() => void createAgentChat(id)}
                    >
                      <Plus className="size-3.5 opacity-70" />
                      New session
                    </DropdownMenuItem>
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <Terminal className="size-3.5 opacity-70" />
                        New session with…
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent className="min-w-[12.5rem]">
                        {launchableClis.map((cli) => (
                          <DropdownMenuItem
                            key={cli.id}
                            onClick={() => void createAgentChat(id, { adapterId: cli.id, view: "chat" })}
                          >
                            <AgentIcon agent={cli.id} className="size-3.5" />
                            <span className="truncate">{cli.name}</span>
                          </DropdownMenuItem>
                        ))}
                        {launchableClis.length > 0 ? <DropdownMenuSeparator /> : null}
                        <DropdownMenuItem onClick={() => void createTerminal(id)}>
                          <Terminal className="size-3.5 opacity-70" />
                          Terminal
                        </DropdownMenuItem>
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem onClick={() => openNewTeam(isHome ? "" : id)}>
                      <Network className="size-3.5 opacity-70" />
                      New team…
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => openNewAutomation(isHome ? "" : id)}>
                      <Clock className="size-3.5 opacity-70" />
                      New automation…
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    {!isHome ? (
                      <>
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger>
                            <Palette className="size-3.5 opacity-70" />
                            Change color
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="min-w-0">
                            {colorSwatches}
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                        {git?.isRepo ? (
                          <DropdownMenuItem onClick={() => setWorktreeOpen(true)}>
                            <GitBranch className="size-3.5 opacity-70" />
                            New worktree…
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuItem
                          shortcut={ProjectShortcuts.rename.label}
                          onClick={() => void renameProjectById(id, name)}
                        >
                          <Pencil className="size-3.5 opacity-70" />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          shortcut={ProjectShortcuts.reveal.label}
                          onClick={() => void OpenInFinder(path)}
                        >
                          <FolderOpen className="size-3.5 opacity-70" />
                          Reveal in Finder
                        </DropdownMenuItem>
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger>
                            <FolderPlus className="size-3.5 opacity-70" />
                            Move to group
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="min-w-[11rem]">
                            {groupId ? (
                              <DropdownMenuItem onClick={() => void moveToGroup("")}>
                                <FolderMinus className="size-3.5 opacity-70" />
                                Remove from group
                              </DropdownMenuItem>
                            ) : null}
                            {projectGroups.map((g) => (
                              <DropdownMenuItem
                                key={g.id}
                                disabled={g.id === groupId}
                                onClick={() => void moveToGroup(g.id)}
                              >
                                <Layers className="size-3.5 opacity-70" />
                                <span className="truncate">{g.name}</span>
                              </DropdownMenuItem>
                            ))}
                            {projectGroups.length > 0 || groupId ? <DropdownMenuSeparator /> : null}
                            <DropdownMenuItem onClick={() => setNewGroupOpen(true)}>
                              <Plus className="size-3.5 opacity-70" />
                              New group…
                            </DropdownMenuItem>
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                      </>
                    ) : null}
                    <DropdownMenuItem onClick={() => void addProjectFolder()}>
                      <FolderPlus className="size-3.5 opacity-70" />
                      Add project…
                    </DropdownMenuItem>
                    {hasAnySessions ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={() =>
                            void requestDeleteProjectSessions(id, isHome ? botOwnSessionIds : undefined)
                          }
                        >
                          <Trash2 className="size-3.5 opacity-70" />
                          Delete all sessions
                        </DropdownMenuItem>
                      </>
                    ) : null}
                    {!isHome ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          shortcut={ProjectShortcuts.remove.label}
                          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                          onClick={() => void removeProjectById(id)}
                        >
                          <FolderMinus className="size-3.5 opacity-70" />
                          Remove project
                        </DropdownMenuItem>
                      </>
                    ) : null}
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
          <ContextMenuContent className="min-w-[13.5rem]">
            <ContextMenuItem
              shortcut={ProjectShortcuts.newTerminal.label}
              onClick={() => void createAgentChat(id)}
            >
              <Plus className="size-3.5 opacity-70" />
              New session
            </ContextMenuItem>
            <ContextMenuSub>
              <ContextMenuSubTrigger>
                <Terminal className="size-3.5 opacity-70" />
                New session with…
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="min-w-[12.5rem]">
                {launchableClis.map((cli) => (
                  <ContextMenuItem
                    key={cli.id}
                    onClick={() => void createAgentChat(id, { adapterId: cli.id, view: "chat" })}
                  >
                    <AgentIcon agent={cli.id} className="size-3.5" />
                    <span className="truncate">{cli.name}</span>
                  </ContextMenuItem>
                ))}
                {launchableClis.length > 0 ? <ContextMenuSeparator /> : null}
                <ContextMenuItem onClick={() => void createTerminal(id)}>
                  <Terminal className="size-3.5 opacity-70" />
                  Terminal
                </ContextMenuItem>
              </ContextMenuSubContent>
            </ContextMenuSub>
            <ContextMenuItem onClick={() => openNewTeam(isHome ? "" : id)}>
              <Network className="size-3.5 opacity-70" />
              New team…
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewAutomation(isHome ? "" : id)}>
              <Clock className="size-3.5 opacity-70" />
              New automation…
            </ContextMenuItem>
            <ContextMenuSeparator />
            {!isHome ? (
              <>
                <ContextMenuSub>
                  <ContextMenuSubTrigger>
                    <Palette className="size-3.5 opacity-70" />
                    Change color
                  </ContextMenuSubTrigger>
                  <ContextMenuSubContent className="min-w-0">
                    {colorSwatches}
                  </ContextMenuSubContent>
                </ContextMenuSub>
                {git?.isRepo ? (
                  <ContextMenuItem onClick={() => setWorktreeOpen(true)}>
                    <GitBranch className="size-3.5 opacity-70" />
                    New worktree…
                  </ContextMenuItem>
                ) : null}
                <ContextMenuItem
                  shortcut={ProjectShortcuts.rename.label}
                  onClick={() => void renameProjectById(id, name)}
                >
                  <Pencil className="size-3.5 opacity-70" />
                  Rename
                </ContextMenuItem>
                <ContextMenuItem
                  shortcut={ProjectShortcuts.reveal.label}
                  onClick={() => void OpenInFinder(path)}
                >
                  <FolderOpen className="size-3.5 opacity-70" />
                  Reveal in Finder
                </ContextMenuItem>
                <ContextMenuSub>
                  <ContextMenuSubTrigger>
                    <FolderPlus className="size-3.5 opacity-70" />
                    Move to group
                  </ContextMenuSubTrigger>
                  <ContextMenuSubContent className="min-w-[11rem]">
                    {groupId ? (
                      <ContextMenuItem onClick={() => void moveToGroup("")}>
                        <FolderMinus className="size-3.5 opacity-70" />
                        Remove from group
                      </ContextMenuItem>
                    ) : null}
                    {projectGroups.map((g) => (
                      <ContextMenuItem
                        key={g.id}
                        disabled={g.id === groupId}
                        onClick={() => void moveToGroup(g.id)}
                      >
                        <Layers className="size-3.5 opacity-70" />
                        <span className="truncate">{g.name}</span>
                      </ContextMenuItem>
                    ))}
                    {projectGroups.length > 0 || groupId ? <ContextMenuSeparator /> : null}
                    <ContextMenuItem onClick={() => setNewGroupOpen(true)}>
                      <Plus className="size-3.5 opacity-70" />
                      New group…
                    </ContextMenuItem>
                  </ContextMenuSubContent>
                </ContextMenuSub>
              </>
            ) : null}
            <ContextMenuItem onClick={() => void addProjectFolder()}>
              <FolderPlus className="size-3.5 opacity-70" />
              Add project…
            </ContextMenuItem>
            {hasAnySessions ? (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onClick={() =>
                    void requestDeleteProjectSessions(id, isHome ? botOwnSessionIds : undefined)
                  }
                >
                  <Trash2 className="size-3.5 opacity-70" />
                  Delete all sessions
                </ContextMenuItem>
              </>
            ) : null}
            {!isHome ? (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem
                  shortcut={ProjectShortcuts.remove.label}
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onClick={() => void removeProjectById(id)}
                >
                  <FolderMinus className="size-3.5 opacity-70" />
                  Remove project
                </ContextMenuItem>
              </>
            ) : null}
          </ContextMenuContent>
        </ContextMenu>
      </div>

      {/* Peek only when collapsed — when expanded keep worktree + sub-session shape. */}
      {!expanded && peekSessions.length > 0 && (
        <ProjectChildren
          projectId={id}
          projectPath={path}
          tree={peekTree}
          openIds={openSessionIds}
          color={accent}
        />
      )}

      {expanded && !isHome && totalPlainOrTeam === 0 ? (
        <div className="pl-4">
          <div className="px-2.5 py-1 text-[11px] text-muted-foreground/70">No sessions yet</div>
        </div>
      ) : null}

      {(expanded ? totalPlainOrTeam > 0 : extraSessions.length > 0) && (
        <Collapsible open={expanded}>
          <CollapsibleContent>
            <ProjectChildren
              projectId={id}
              projectPath={path}
              tree={expanded ? tree : extraTree}
              openIds={openSessionIds}
              color={accent}
              teams={
                expanded && shownTeams.length > 0 ? (
                  <div className="mt-0.5 min-w-0 space-y-0.5">
                    {shownTeams.map((team) => (
                      <TeamRow
                        key={team.id}
                        team={team}
                        accent={accent}
                        roles={roles}
                        clis={teamClis}
                      />
                    ))}
                  </div>
                ) : null
              }
            />
          </CollapsibleContent>
        </Collapsible>
      )}

      {!isHome && git?.isRepo ? (
        <GitWorktreePicker
          open={worktreeOpen}
          onOpenChange={setWorktreeOpen}
          projectId={id}
          path={path}
        />
      ) : null}
      {!isHome ? (
        <ProjectGroupDialog
          open={newGroupOpen}
          title="New project group"
          description={`Create a group and move "${name}" into it.`}
          submitLabel="Create"
          onOpenChange={setNewGroupOpen}
          onSubmit={async (groupName) => {
            const g = await CreateProjectGroup(groupName);
            uiStore.set({
              projectGroups: [...uiStore.get().projectGroups, g],
            });
            await moveToGroup(g.id);
          }}
        />
      ) : null}
    </div>
  );
}
