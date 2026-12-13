import { useMemo, useState } from "react";
import {
  Archive,
  Check,
  ChevronRight,
  Clock,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Home,
  Layers,
  MessageSquareText,
  Network,
  Palette,
  Pencil,
  Plus,
  SquareTerminal,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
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
import { useGitStatus, useGitWorktrees } from "@/queries";
import { GitDirtyDot, GitToolkitPopover, GitWorktreePicker } from "@/features/git";
import { asWorktrees } from "@/features/git/types";
import { ScheduleRow, openNewSchedule, useSidebarSchedules } from "@/features/schedules";
import {
  OrchestratorRow,
  collectOrchestratorSessionIds,
  openNewOrchestrator,
  useOrchestratorsData,
} from "@/features/orchestrators";
import { createAgentChat, createTerminal, isUnbound, setActiveScope } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { ExtensionRunsRow } from "./ExtensionRunsRow";
import { groupExtensionRuns } from "./extensionRuns";
import { requestDeleteProjectSessions } from "@/lib/panes";
import { requestArchiveSessions } from "@/lib/sessionArchive";
import { addProjectFolder, removeProjectById, renameProjectById } from "@/lib/menuActions";
import { ProjectShortcuts } from "@/lib/menuShortcuts";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { PROJECT_COLORS, projectAccent } from "@/lib/projectColors";
import { collectNodeIds, groupProjectSessions, sessionsUnder } from "./groupProjectSessions";
import { useSidebarContentMatches, useSidebarNow, useSidebarQuery } from "./SidebarFilter";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { ROLLUP_LABEL, animForStatus, formatAge, latestActivity, rollupStatus } from "./sidebarStatus";
import { useSlidingHighlight } from "./useSlidingHighlight";
import {
  isProjectDragClick,
  startProjectDrag,
  useProjectDragging,
  useProjectDropMark,
} from "./projectDrag";
import { matchedOnlyInConversation, sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
import { SessionRow } from "./SessionRow";
import { ProjectChildren } from "./ProjectChildren";
import { ProjectColorTick } from "./ProjectColorTick";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { NewSessionWithSubmenu } from "./NewSessionWithSubmenu";
import { useBotOwnSessionIds, useSessionLocks } from "./SessionLocks";
import { SIDEBAR_PROJECT_STICKY_TOP, SIDEBAR_STICKY_SEAL } from "./sidebarLayout";
import { PROJECT_ROW_RAIL_LEFT, TREE_LINE_CLASS } from "./treeGeometry";

export function ProjectRow({
  id,
  name,
  path,
  color,
  groupId,
  isHome = false,
  revealAll = false,
  mode = "tree",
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
  /**
   * tree: a foldable row in the projects list. open: the one-project column's
   * heading with its sessions always shown. header: the heading alone, when
   * another view lists the sessions.
   */
  mode?: "tree" | "open" | "header";
}) {
  const allSessions = useUI((s) => s.sessions);
  const layoutKey = useUI((s) => collectSessionIds(s.splitTree).join("\0"));
  const { orchestrators, roles, clis: orchestratorClis } = useOrchestratorsData();
  const botOwnSessionIds = useBotOwnSessionIds();
  const sessionLocks = useSessionLocks();

  const projectOrchestrators = useMemo(
    () => orchestrators.filter((t) => (isHome ? isUnbound(t.projectId || "") : t.projectId === id)),
    [orchestrators, id, isHome]
  );
  const orchestratorSessionIds = useMemo(
    () => collectOrchestratorSessionIds(projectOrchestrators),
    [projectOrchestrators]
  );

  // Sidebar sessions exclude orchestrator sessions, bottom-panel terminals, and bot own chats.
  const projectSessions = useMemo(
    () =>
      allSessions.filter((s) => {
        if (orchestratorSessionIds.has(s.id) || isPanelTerminal(s)) return false;
        if (isHome) return isUnbound(s.projectId) && !botOwnSessionIds.has(s.id);
        return s.projectId === id;
      }),
    [allSessions, id, isHome, orchestratorSessionIds, botOwnSessionIds]
  );
  // Extensions' background runs sit under one row per extension.
  const sessions = useMemo(() => projectSessions.filter((s) => !s.background), [projectSessions]);
  const extensionRuns = useMemo(() => groupExtensionRuns(projectSessions), [projectSessions]);

  const collapsed = useUI((s) => !!s.collapsedProjects[id]);
  const layoutIds = useMemo(() => new Set(layoutKey ? layoutKey.split("\0") : []), [layoutKey]);
  const openSessionIds = useMemo(
    () => new Set(sessions.map((s) => s.id).filter((sid) => layoutIds.has(sid))),
    [sessions, layoutIds]
  );
  // The one being worked in keeps what it started in view: that is where its
  // delegated work is followed.
  const focusedId = useUI((s) => (s.collapsedProjects[id] ? s.focusedSessionId : null));
  const under = useMemo(() => sessionsUnder(sessions, focusedId), [sessions, focusedId]);
  // Peek stays outside the collapsible so open/pinned never animate away on collapse.
  const peekSessions = useMemo(
    () => sessions.filter((s) => openSessionIds.has(s.id) || s.pinned || under.has(s.id)),
    [sessions, openSessionIds, under]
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
  const contentIds = useSidebarContentMatches().ids;
  const shownSessions = useMemo(() => {
    if (!filtering || projectHit) return sessions;
    return sessions.filter((session) => sessionMatchesQuery(session, query, contentIds));
  }, [filtering, projectHit, sessions, query, contentIds]);
  // Hits only in what was said fold under their own heading, after the tree.
  const conversationOnly = useMemo(() => {
    if (!filtering || projectHit) return [];
    return shownSessions.filter((s) => matchedOnlyInConversation(s, query, contentIds));
  }, [filtering, projectHit, shownSessions, query, contentIds]);
  const titledSessions = useMemo(() => {
    if (!conversationOnly.length) return shownSessions;
    const only = new Set(conversationOnly.map((s) => s.id));
    return shownSessions.filter((s) => !only.has(s.id));
  }, [shownSessions, conversationOnly]);
  const shownOrchestrators = useMemo(() => {
    // Archived orchestrators live in the sidebar's archive, not the project.
    const live = projectOrchestrators.filter((t) => !t.archivedAt);
    if (!filtering || projectHit) return live;
    return live.filter(
      (t) =>
        textMatchesQuery(t.title, query) ||
        t.members.some((m) => textMatchesQuery(m.name || m.role, query))
    );
  }, [filtering, projectHit, projectOrchestrators, query]);

  const schedules = useSidebarSchedules();
  const shownSchedules = useMemo(
    () =>
      schedules.filter(
        (a) =>
          (isHome ? isUnbound(a.projectId) : a.projectId === id) && (projectHit || textMatchesQuery(a.name, query))
      ),
    [schedules, id, isHome, projectHit, query]
  );

  const { data: gitData } = useGitStatus(isHome ? undefined : path);
  const git = isHome
    ? undefined
    : (gitData as { isRepo?: boolean; branch?: string; dirty?: boolean } | undefined);
  const pinnedOpen = mode !== "tree";
  const expanded = filtering || pinnedOpen || !collapsed;
  const { data: worktreesData } = useGitWorktrees(path, !isHome && !!git?.isRepo && expanded);
  const linkedWorktrees = useMemo(() => {
    if (isHome || (filtering && !projectHit)) return [];
    return asWorktrees(worktreesData)
      .filter((w) => !w.main && !w.prunable && !!w.path)
      .map((w) => ({ path: w.path, branch: w.branch }));
  }, [isHome, filtering, projectHit, worktreesData]);

  const tree = useMemo(
    () => groupProjectSessions(filtering ? titledSessions : sessions, path, linkedWorktrees),
    [filtering, titledSessions, sessions, path, linkedWorktrees]
  );
  const peekTree = useMemo(() => groupProjectSessions(peekSessions, path), [peekSessions, path]);
  const extraTree = useMemo(
    () => groupProjectSessions(extraSessions, path, linkedWorktrees),
    [extraSessions, path, linkedWorktrees]
  );

  const gitOpen = useUI((s) => s.gitPanel?.paneId === `project:${id}`);
  const projectGroups = useUI((s) => s.projectGroups);
  const rowActive = gitOpen;
  const [worktreeOpen, setWorktreeOpen] = useState(false);
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const accent = projectAccent(color);
  const active = useUI((s) => {
    const focused = s.sessions.find((x) => x.id === s.focusedSessionId);
    if (
      focused &&
      !isPanelTerminal(focused) &&
      !focused.botId &&
      !botOwnSessionIds.has(focused.id)
    ) {
      return isHome ? isUnbound(focused.projectId) : focused.projectId === id;
    }
    return isHome ? isUnbound(s.activeScope) : s.activeScope === id;
  });
  const highlightRef = useSlidingHighlight<HTMLSpanElement>(active);
  // Open, the row speaks for its own sessions (worktrees have their own
  // headers); folded, it rolls them all up.
  const ownIds = useMemo(() => collectNodeIds(groupProjectSessions(sessions, path).roots), [sessions, path]);
  const allIds = useMemo(() => sessions.map((s) => s.id), [sessions]);
  const statusIds = expanded && mode !== "header" ? ownIds : allIds;
  const status = useUI((s) => rollupStatus(s.paneAnimations, statusIds));
  const lastActive = useUI((s) => latestActivity(sessions, s.sessionActivityAt));
  const sidebarNow = useSidebarNow();
  const rawDropMark = useProjectDropMark(id);
  const rawDragging = useProjectDragging(id);
  const dropMark = isHome ? null : rawDropMark;
  const dragging = isHome ? false : rawDragging;

  if (
    mode === "tree" &&
    filtering &&
    !projectHit &&
    shownSessions.length === 0 &&
    shownOrchestrators.length === 0 &&
    shownSchedules.length === 0
  ) {
    return null;
  }
  const showChildren = mode !== "header";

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

  // What "Archive all" takes: the user's own sessions, not pinned ones.
  const archivable = sessions.filter((s) => !s.pinned && !s.botId && !s.background && !sessionLocks.has(s.id));

  const totalPlainOrOrchestrator =
    shownSessions.length +
    shownOrchestrators.length +
    shownSchedules.length +
    tree.worktrees.length +
    extensionRuns.length;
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

  const showRail =
    showChildren &&
    ((expanded && totalPlainOrOrchestrator > 0) || (!expanded && peekSessions.length > 0));

  return (
    <div className="relative min-w-0">
      <div
        className={cn(
          "sticky z-10 -mx-2 bg-sidebar px-2",
          pinnedOpen ? "top-0" : SIDEBAR_PROJECT_STICKY_TOP,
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
                if (!filtering && !isHome && !pinnedOpen) startProjectDrag(e, id);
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
              {showRail ? (
                <span
                  aria-hidden
                  className={cn("pointer-events-none absolute bottom-0 z-[1] w-px", TREE_LINE_CLASS)}
                  style={{
                    left: PROJECT_ROW_RAIL_LEFT,
                    top: status || isHome ? "calc(50% + 9px)" : "calc(50% + 5px)",
                  }}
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
                label={
                  pinnedOpen
                    ? status
                      ? ROLLUP_LABEL[status]
                      : name
                    : status
                      ? `${ROLLUP_LABEL[status]} · ${expanded ? "Collapse" : "Expand"}`
                      : expanded
                        ? "Collapse"
                        : "Expand"
                }
                side="right"
              >
                <button
                  type="button"
                  aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`}
                  className="relative flex size-[18px] shrink-0 cursor-pointer items-center justify-center text-muted-foreground hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (filtering || pinnedOpen || isProjectDragClick()) return;
                    toggleProjectCollapsed(id);
                  }}
                >
                  {/* At rest the colour swatch; while any session is live, one orb
                      for the loudest state, in the project colour. */}
                  <span
                    className={cn(
                      "flex items-center justify-center transition-opacity duration-200",
                      !pinnedOpen && "group-hover:opacity-0"
                    )}
                  >
                    {status ? (
                      <AgentStatusOrb
                        state={animForStatus(status)}
                        size={18}
                        color={isHome ? undefined : accent}
                      />
                    ) : isHome ? (
                      <Home className="size-4 text-muted-foreground" aria-hidden />
                    ) : (
                      <ProjectColorTick color={accent} />
                    )}
                  </span>
                  <ChevronRight
                    className={cn(
                      "absolute size-3.5 opacity-0 transition-[transform,opacity] duration-200 group-hover:opacity-100",
                      expanded && "rotate-90",
                      pinnedOpen && "hidden"
                    )}
                  />
                </button>
              </WithTooltip>
              <button
                type="button"
                data-nav-row=""
                className={cn(
                  "relative flex min-w-0 flex-1 cursor-pointer items-center py-1 pr-1 text-left text-[13.5px] leading-tight",
                  NAV_ROW_FOCUS,
                  active ? "font-medium text-foreground" : "text-foreground/80",
                  "group-hover:[mask-image:linear-gradient(to_left,transparent_22px,black_46px)]",
                  rowActive && "[mask-image:linear-gradient(to_left,transparent_22px,black_46px)]"
                )}
                onClick={() => {
                  if (isProjectDragClick()) return;
                  if (!filtering && !pinnedOpen) toggleProjectCollapsed(id);
                  void setActiveScope(id);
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
            <NewSessionWithSubmenu projectId={id} />
            <ContextMenuItem onClick={() => void createTerminal(id)}>
              <SquareTerminal className="size-3.5 opacity-70" />
              New terminal
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewOrchestrator(isHome ? "" : id)}>
              <Network className="size-3.5 opacity-70" />
              New orchestrator…
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewSchedule(isHome ? "" : id)}>
              <Clock className="size-3.5 opacity-70" />
              New schedule…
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
                {archivable.length > 0 ? (
                  <ContextMenuItem
                    onClick={() => void requestArchiveSessions(archivable, isHome ? "Home" : name)}
                  >
                    <Archive className="size-3.5 opacity-70" />
                    Archive all sessions…
                  </ContextMenuItem>
                ) : null}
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
      {showChildren && !expanded && peekSessions.length > 0 && (
        <ProjectChildren
          projectId={id}
          projectPath={path}
          tree={peekTree}
          openIds={openSessionIds}
          color={accent}
        />
      )}

      {showChildren && expanded && !isHome && totalPlainOrOrchestrator === 0 ? (
        <div className="pl-4">
          <div className="px-2.5 py-0.5 text-[11px] text-muted-foreground/70">No sessions yet</div>
        </div>
      ) : null}

      {showChildren && (expanded ? totalPlainOrOrchestrator > 0 : extraSessions.length > 0) && (
        <Collapsible open={expanded}>
          <CollapsibleContent>
            <ProjectChildren
              projectId={id}
              projectPath={path}
              tree={expanded ? tree : extraTree}
              openIds={openSessionIds}
              color={accent}
              orchestrators={
                expanded && shownOrchestrators.length + shownSchedules.length + extensionRuns.length > 0 ? (
                  <div className="min-w-0 space-y-0.5">
                    {shownOrchestrators.map((orchestrator) => (
                      <OrchestratorRow
                        key={orchestrator.id}
                        orchestrator={orchestrator}
                        accent={accent}
                        roles={roles}
                        clis={orchestratorClis}
                      />
                    ))}
                    {shownSchedules.map((schedule) => (
                      <ScheduleRow key={schedule.id} schedule={schedule} color={accent} />
                    ))}
                    {extensionRuns.map(([extensionId, runs]) => (
                      <ExtensionRunsRow
                        key={extensionId}
                        extensionId={extensionId}
                        sessions={runs}
                        openIds={openSessionIds}
                      />
                    ))}
                  </div>
                ) : null
              }
            />
          </CollapsibleContent>
        </Collapsible>
      )}

      {showChildren && conversationOnly.length > 0 ? (
        <div className="pl-4">
          <div className="flex items-center gap-1.5 px-3 pb-0.5 pt-1.5 text-[10px] uppercase tracking-wider text-muted-foreground/60">
            <MessageSquareText className="size-3" aria-hidden />
            In conversation
          </div>
          <div className="flex flex-col gap-1 py-0.5">
            {conversationOnly.map((s) => (
              <SessionRow key={s.id} session={s} openInPane={openSessionIds.has(s.id)} />
            ))}
          </div>
        </div>
      ) : null}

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
