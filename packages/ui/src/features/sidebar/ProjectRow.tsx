import { memo, useMemo } from "react";
import { ChevronRight, Home, MessageSquareText, Plus } from "lucide-react";
import { GitDirtyDot } from "@/features/git";
import { asWorktrees } from "@/features/git/types";
import { OrchestratorRow, useOrchestratorsData } from "@/features/orchestrators";
import { ScheduleRow, useSidebarSchedules } from "@/features/schedules";
import { formatTime } from "@/lib/formatTime";
import { goToProject } from "@/lib/goToProject";
import { useAwayMachine } from "@/lib/machines";
import { isMachineHome, machineOfPath } from "@/lib/machineNames";
import { ProjectShortcuts } from "@/lib/menuShortcuts";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { projectAccent } from "@/lib/projectColors";
import { createAgentChat, isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { cn } from "@/lib/utils";
import { useTransitionedList, vtKey } from "@/lib/viewTransition";
import { useGitStatus, useGitWorktrees } from "@/queries";
import { toggleProjectCollapsed, useUI } from "@/store/ui";
import { AgentStatusOrb } from "./AgentStatusOrb";
import { ExtensionRunsRow } from "./ExtensionRunsRow";
import { groupExtensionRuns } from "./extensionRuns";
import { glideSidebar } from "./glideSidebar";
import { collectNodeIds, groupProjectSessions, sessionsUnder } from "./groupProjectSessions";
import { useOpenTabs } from "./openTabs";
import { ProjectChildren } from "./ProjectChildren";
import {
  isProjectDragClick,
  startProjectDrag,
  useProjectDragging,
  useProjectDropMark,
} from "./projectDrag";
import { useProjectSessions } from "./projectSessions";
import { openRowMenu, useRowMenuOpen } from "./rowMenu";
import { takeScheduleRuns } from "./scheduleSessions";
import { useBotOwnSessionIds } from "./SessionLocks";
import { SessionRow } from "./SessionRow";
import { SessionTree } from "./SessionTree";
import { useSidebarContentMatches, useSidebarNow, useSidebarQuery } from "./SidebarFilter";
import { SIDEBAR_PROJECT_STICKY_TOP, SIDEBAR_STICKY_SEAL } from "./sidebarLayout";
import { matchedOnlyInConversation, sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
import { ROLLUP_LABEL, animForStatus, formatAge, latestActivity, rollupStatus } from "./sidebarStatus";
import { useSlidingHighlight } from "./useSlidingHighlight";

export const ProjectRow = memo(function ProjectRow({
  id,
  name,
  path,
  color,
  isHome = false,
  revealAll = false,
  mode = "tree",
}: {
  id: string;
  name: string;
  path: string;
  color?: string;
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
  // Another computer's Home: a project like the rest, but for how it looks.
  const isFarHome = isMachineHome(id);
  const away = !!useAwayMachine(machineOfPath(path));
  const { orchestrators, roles, clis: orchestratorClis } = useOrchestratorsData();
  const botOwnSessionIds = useBotOwnSessionIds();
  const projectOrchestrators = useMemo(
    () => orchestrators.filter((t) => !t.keptBy && (isHome ? isUnbound(t.projectId || "") : t.projectId === id)),
    [orchestrators, id, isHome]
  );
  const projectSessions = useProjectSessions(id);
  // Extensions' background runs sit under one row per extension.
  const sessions = useMemo(() => projectSessions.filter((s) => !s.background), [projectSessions]);
  const extensionRuns = useMemo(() => groupExtensionRuns(projectSessions), [projectSessions]);

  const collapsed = useUI((s) => !!s.collapsedProjects[id]);
  const openSessionIds = useOpenTabs();
  // The one being worked in keeps what it started in view: that is where its
  // delegated work is followed.
  const focusedId = useUI((s) => (s.collapsedProjects[id] ? s.focusedSessionId : null));
  const under = useMemo(() => sessionsUnder(sessions, focusedId), [sessions, focusedId]);
  // What a folded project still lists: open and pinned ones never fold away.
  const peekSessions = useMemo(
    () => sessions.filter((s) => openSessionIds.has(s.id) || s.pinned || under.has(s.id)),
    [sessions, openSessionIds, under]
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

  const grouped = useMemo(
    () => groupProjectSessions(filtering ? titledSessions : sessions, path, linkedWorktrees),
    [filtering, titledSessions, sessions, path, linkedWorktrees]
  );
  // What a schedule runs in is listed under it, not among the user's own.
  const { rest, under: scheduleRuns } = useMemo(
    () => takeScheduleRuns(grouped.roots, shownSchedules),
    [grouped, shownSchedules]
  );
  const tree = useMemo(() => ({ ...grouped, roots: rest }), [grouped, rest]);
  const nextScheduleRows = useMemo(
    () => shownSchedules.map((schedule) => ({ schedule, runs: scheduleRuns.get(schedule.id) })),
    [shownSchedules, scheduleRuns]
  );
  const scheduleRows = useTransitionedList(
    nextScheduleRows,
    nextScheduleRows.map((r) => `${r.schedule.id}:${r.runs?.map((n) => n.session.id).join() ?? ""}`).join("|"),
    !filtering
  );
  const peekTree = useMemo(() => groupProjectSessions(peekSessions, path), [peekSessions, path]);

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
  const highlightRef = useSlidingHighlight<HTMLSpanElement>(active && !pinnedOpen);
  // Open, the row speaks for its own sessions (worktrees have their own
  // headers); folded, it rolls them all up.
  const ownIds = useMemo(() => collectNodeIds(groupProjectSessions(sessions, path).roots), [sessions, path]);
  const allIds = useMemo(() => sessions.map((s) => s.id), [sessions]);
  const statusIds = expanded && mode !== "header" ? ownIds : allIds;
  const status = useUI((s) => rollupStatus(s.paneAnimations, statusIds, s.sessionStates));
  const lastActive = useUI((s) => latestActivity(sessions, s.sessionActivityAt));
  const sidebarNow = useSidebarNow();
  const rawDropMark = useProjectDropMark(id);
  const rawDragging = useProjectDragging(id);
  const dropMark = isHome ? null : rawDropMark;
  const dragging = isHome ? false : rawDragging;

  const menuOpen = useRowMenuOpen("project", id);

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

  const totalPlainOrOrchestrator =
    shownSessions.length +
    shownOrchestrators.length +
    shownSchedules.length +
    tree.worktrees.length +
    extensionRuns.length;

  const fold = () => {
    if (!filtering && !pinnedOpen) glideSidebar(() => toggleProjectCollapsed(id));
  };
  // The one in front folds; another is gone to, and opens.
  const onPick = () => {
    if (isProjectDragClick()) return;
    if (active) {
      fold();
      return;
    }
    if (collapsed) fold();
    void goToProject(id);
  };

  return (
    <div className={cn("min-w-0", expanded && "pb-1")}>
      <div
        className={cn(
          "sticky z-10 -ml-2 bg-sidebar pl-2",
          pinnedOpen ? "top-0" : SIDEBAR_PROJECT_STICKY_TOP,
          SIDEBAR_STICKY_SEAL
        )}
        {...vtKey(`p-${id}`)}
      >
        <div
          className={cn(
            "group relative flex h-8 pointer-coarse:h-11 w-full min-w-0 items-center gap-2 rounded-md pl-2 pr-1 transition-colors",
            !active && "hover:bg-hover",
            menuOpen && !active && "bg-hover",
            dragging && "opacity-50"
          )}
          data-project-row={isHome || isFarHome ? undefined : id}
          onContextMenu={(e) => openRowMenu(e, "project", id)}
          onPointerDown={(e) => {
            if (e.pointerType !== "touch" && !filtering && !isHome && !isFarHome && !pinnedOpen) startProjectDrag(e, id);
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
          {/* A heading isn't a choice among rows: only the tree's rows show which is on. */}
          <span
            ref={highlightRef}
            aria-hidden
            className={cn(
              "pointer-events-none absolute inset-0 rounded-md bg-muted/70 transition-transform",
              active && !pinnedOpen ? "opacity-100" : "opacity-0"
            )}
          />
          <button
            type="button"
            tabIndex={-1}
            disabled={pinnedOpen}
            aria-expanded={pinnedOpen ? undefined : expanded}
            aria-label={expanded ? `Collapse ${name}` : `Expand ${name}`}
            title={status ? ROLLUP_LABEL[status] : pinnedOpen ? undefined : expanded ? `Collapse ${name}` : `Expand ${name}`}
            className="relative flex size-[18px] shrink-0 items-center justify-center rounded text-muted-foreground focus-ring hover:text-foreground enabled:cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              if (!isProjectDragClick()) fold();
            }}
          >
            {/* At rest the colour swatch; while any session is live, one orb
                for the loudest state, in the project colour. */}
            <span
              className={cn(
                "flex items-center justify-center transition-opacity",
                !pinnedOpen && "group-hover:opacity-0"
              )}
            >
              {status ? (
                <AgentStatusOrb
                  state={animForStatus(status)}
                  failed={status === "failed"}
                  size={18}
                  color={isHome || isFarHome ? undefined : accent}
                />
              ) : isHome || isFarHome ? (
                <Home className="size-4 text-muted-foreground" aria-hidden />
              ) : (
                <span aria-hidden className="size-3 rounded-[4px]" style={{ backgroundColor: accent }} />
              )}
            </span>
            <ChevronRight
              className={cn(
                "absolute size-3.5 opacity-0 transition-[rotate,opacity] duration-(--motion-quick) ease-snappy group-hover:opacity-100",
                expanded && "rotate-90",
                pinnedOpen && "hidden"
              )}
            />
          </button>
          <button
            type="button"
            data-nav-row=""
            title={isHome ? undefined : path}
            className={cn(
              "relative flex min-w-0 flex-1 cursor-pointer items-center py-1 text-left text-read leading-tight",
              NAV_ROW_FOCUS,
              active ? "font-medium text-foreground" : away ? "text-muted-foreground" : "text-foreground/80",
              pinnedOpen
                ? "pr-7"
                : "pr-1 pointer-coarse:pr-10 group-hover:[mask-image:linear-gradient(to_left,transparent_22px,black_46px)]"
            )}
            onClick={onPick}
          >
            <span className="flex min-w-0 flex-1 items-center gap-1.5">
              <span className="min-w-0 truncate">{name}</span>
              {git?.dirty ? <GitDirtyDot /> : null}
              {/* The orb already says something is happening now. */}
              {lastActive && !status ? (
                <span
                  className="ml-auto shrink-0 pl-1 text-meta font-normal tabular-nums text-muted-foreground/70"
                  title={`Last active ${formatTime(lastActive, sidebarNow)}`}
                >
                  {formatAge(lastActive, sidebarNow)}
                </span>
              ) : null}
            </span>
          </button>
          {away ? null : <button
            type="button"
            tabIndex={-1}
            data-no-project-drag
            title={`New session (${ProjectShortcuts.newTerminal.label})`}
            aria-label={`New session in ${name}`}
            className={cn(
              "absolute right-1 top-1/2 z-10 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-opacity focus-ring hover:bg-hover hover:text-foreground",
              !pinnedOpen && "opacity-0 focus-visible:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100"
            )}
            onClick={(e) => {
              e.stopPropagation();
              void createAgentChat(id);
            }}
          >
            <Plus className="size-3.5" />
          </button>}
        </div>
      </div>

      {showChildren && expanded && !isHome && !isFarHome && totalPlainOrOrchestrator === 0 ? (
        <div className="pl-4" {...vtKey(`empty-${id}`)}>
          <div className="px-2.5 py-1 text-meta text-muted-foreground/70">No sessions yet</div>
        </div>
      ) : null}

      {/* One list whether folded or not: folded it is cut to the open and pinned
          ones, so those stay the rows they were and glide up. */}
      {showChildren && (expanded ? totalPlainOrOrchestrator > 0 : peekSessions.length > 0) ? (
        <ProjectChildren
          projectId={id}
          projectPath={path}
          tree={expanded ? tree : peekTree}
          openIds={openSessionIds}
          color={accent}
          orchestrators={
            expanded && shownOrchestrators.length + scheduleRows.length + extensionRuns.length > 0 ? (
              <div className="mt-0.5 min-w-0 space-y-0.5">
                {shownOrchestrators.map((orchestrator) => (
                  <OrchestratorRow
                    key={orchestrator.id}
                    orchestrator={orchestrator}
                    accent={accent}
                    roles={roles}
                    clis={orchestratorClis}
                  />
                ))}
                {scheduleRows.map(({ schedule, runs }) => (
                  <div key={schedule.id} className="min-w-0">
                    <ScheduleRow schedule={schedule} color={accent} />
                    {runs ? <SessionTree roots={runs} openIds={openSessionIds} depth={1} /> : null}
                  </div>
                ))}
                {extensionRuns.map(([extensionId, runs]) => (
                  <ExtensionRunsRow
                    key={extensionId}
                    extensionId={extensionId}
                    sessions={runs}
                    openIds={openSessionIds}
                    vtId={`${id}-${extensionId}`}
                  />
                ))}
              </div>
            ) : null
          }
        />
      ) : null}

      {showChildren && conversationOnly.length > 0 ? (
        <div className="pl-4">
          <div className="flex items-center gap-1.5 px-3 pb-0.5 pt-1.5 text-meta uppercase tracking-wider text-muted-foreground/70">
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
    </div>
  );
});
