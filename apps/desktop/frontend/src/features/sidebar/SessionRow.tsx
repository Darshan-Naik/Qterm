import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import {
  Archive,
  ArrowUpRight,
  CalendarClock,
  Copy,
  GitFork,
  Link2,
  Lock,
  MessageSquare,
  PanelLeftClose,
  Pencil,
  Pin,
  SquareTerminal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { collectSessionIds, uiStore, useUI, type SessionInfo } from "@/store/ui";
import { SessionManager } from "../../../wailsjs/go/main/App";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { renameSession } from "@/lib/sessionRename";
import { viewportRect } from "@/lib/viewportRect";
import { formatTime } from "@/lib/formatTime";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, promotePreviewSession } from "@/lib/sessions";
import { closeSessionPanes, requestDeleteSelectedSessions, requestDeleteSession } from "@/lib/panes";
import {
  archiveSelectedSessions,
  archiveSession,
  forkSession,
} from "@/lib/sessionArchive";
import { HandoffContextSubmenu } from "@/features/handoff";
import { switchSessionView } from "@/features/panes/switchSessionView";
import { getSelectionAnchor, selectSession, setSelectionAnchor } from "@/lib/sessionSelection";
import { toggleSessionPin } from "@/lib/sessionPin";
import { backgroundDetail } from "@/lib/sessionStates";
import {
  refreshHistoryAgents,
  requestBulkDelete,
  requestDeleteWithHistory,
  useHasAgentHistory,
} from "@/lib/sessionHistoryDelete";
import {
  SESSION_DRAG_MIME,
  beginSessionDrag,
  canReorderOnto,
  finishSessionDragFromPoint,
  getActiveSessionDragId,
  isSessionDragActive,
  markSessionDropHandled,
  reorderSessionDrop,
  rowDropPlace,
  subscribeSessionDrag,
  trackSessionDragPoint,
} from "@/lib/sessionDrag";
import { ProjectShortcuts, TerminalShortcuts } from "@/lib/menuShortcuts";
import { undockSession } from "@/features/panels";
import { GitMenuLabel, GitToolkitPopover, isSessionWorktree, openGitToolkitAt } from "@/features/git";
import { formatNextRun, formatRunTimestamp, timingLabel } from "@/features/schedules/format";
import { isOver } from "@/features/schedules/scheduleRows";
import type { Schedule } from "@/features/schedules/types";
import { useOrchestratorsData } from "@/features/orchestrators";
import { useSchedules, useBots, useGitStatus } from "@/queries";
import { RENAME_SESSION_EVENT } from "@/features/panes/PaneTitle";
import { dismissExclusiveMenus } from "@/hooks/useExclusiveMenu";
import { AgentMark } from "./AgentMark";
import { SessionDisclosure } from "./SessionDisclosure";
import { SessionNestingGuides } from "./SessionNestingGuides";
import { INDENT_PX } from "./treeGeometry";
import { SessionFlowTitle } from "./SessionFlowTitle";
import { useSidebarNow } from "./SidebarFilter";
import { useSessionLock } from "./SessionLocks";
import { SessionPullRequestMark } from "./SessionPullRequestMark";
import { SessionProjectLine, type ProjectLineInfo } from "./SessionProjectLine";
import { isLiveAgentStatus } from "./AgentStatusOrb";
import {
  formatAge,
  sessionRowTitle,
  sessionStatusDetail,
  statusOfAnim,
  statusTextClass,
} from "./sidebarStatus";

function copySessionId(id: string) {
  void navigator.clipboard?.writeText(id).then(
    () => toast.message("Session ID copied"),
    () => toast.error("Could not copy session ID")
  );
}

function copySessionLink(id: string) {
  const link = `qterm://session/${id}`;
  void navigator.clipboard?.writeText(link).then(
    () => toast.message("Session link copied", { description: link }),
    () => toast.error("Could not copy session link")
  );
}

type ManagedOwner = {
  kind: string;
  ownerName: string;
  ownerSessionId?: string;
  color?: string;
};

type BotMetaLite = { id: string; name: string; color?: string; sessionId?: string };

function NextRunTail({
  nextRunAt,
  now,
  title,
  hidden,
  hideOnHover,
}: {
  nextRunAt: number;
  now: number;
  title: string;
  hidden?: boolean;
  hideOnHover?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex min-w-5 shrink-0 items-center gap-1 text-right text-[10.5px] font-normal tabular-nums text-muted-foreground/60 transition-opacity duration-150 ease-out",
        hideOnHover && "group-hover/row:hidden",
        hidden && "opacity-0"
      )}
      title={title}
    >
      <CalendarClock className="size-3 shrink-0" aria-hidden />
      {formatNextRun(nextRunAt, now)}
    </span>
  );
}

export function SessionRow({
  session,
  openInPane: openInPaneProp,
  depth = 0,
  trail = [],
  foldable = 0,
  folded = false,
  onToggleFold,
  projectLine,
  trunkElbow = null,
}: {
  session: SessionInfo;
  /** When set by parent (project row). Unbound rows compute this themselves. */
  openInPane?: boolean;
  /** Nesting level for sub-sessions under a parent in the project rail. */
  depth?: number;
  /** Per level on the path to this row: true where that level has a later sibling. */
  trail?: readonly boolean[];
  /** Number of sub-sessions; non-zero rows get a fold triangle. */
  foldable?: number;
  folded?: boolean;
  onToggleFold?: (sessionId: string) => void;
  /** Names the row's project in lists that span several. */
  projectLine?: ProjectLineInfo;
  /** Elbow from the project or worktree spine. Root rows only. */
  trunkElbow?: { left: number; width: number } | null;
}) {
  const focused = useUI((s) => s.focusedSessionId === session.id);
  const isPreview = useUI((s) => s.previewSessionId === session.id);
  const selected = useUI((s) => s.selectedSessionIds.includes(session.id));
  const openInTree = useUI((s) =>
    openInPaneProp != null ? openInPaneProp : collectSessionIds(s.splitTree).includes(session.id)
  );
  const project = useUI((s) => s.projects.find((p) => p.id === session.projectId));
  const anim = useUI((s) => s.paneAnimations[session.id] || "none");
  const agent = useUI(
    (s) => s.sessionAgents[session.id] || session.adapterId || session.agentCli || ""
  );
  const notice = useUI((s) => s.sessionNotices[session.id] || "");
  const failed = useUI((s) => !!s.sessionStates[session.id]?.failed);
  const background = useUI((s) => backgroundDetail(s.sessionStates[session.id]));
  const activityAt = useUI((s) => s.sessionActivityAt[session.id] || 0);
  const selectedCount = useUI((s) =>
    s.selectedSessionIds.includes(session.id) ? s.selectedSessionIds.length : 0
  );
  const lock = useSessionLock(session.id);
  const hasHistory = useHasAgentHistory(session);
  const { data: botsData } = useBots();
  const { data: schedulesData } = useSchedules();
  const { orchestrators } = useOrchestratorsData();
  const [backendManager, setBackendManager] = useState<ManagedOwner | null | undefined>(undefined);

  const schedule = useMemo<Schedule | null>(() => {
    const list = (schedulesData as Schedule[] | undefined) || [];
    const bound = list.filter((a) => a.sessionId === session.id && !a.archivedAt && !isOver(a));
    return bound.find((a) => a.enabled) ?? bound[0] ?? null;
  }, [schedulesData, session.id]);

  const inferredManager = useMemo<ManagedOwner | null>(() => {
    const bots = (botsData as BotMetaLite[] | undefined) || [];
    if (lock) {
      const bot = bots.find((b) => b.name === lock.owner);
      return {
        kind: "bot",
        ownerName: lock.owner,
        ownerSessionId: bot?.sessionId && bot.sessionId !== session.id ? bot.sessionId : undefined,
        color: lock.color ?? bot?.color,
      };
    }
    for (const orchestrator of orchestrators) {
      if (orchestrator.leadSessionId === session.id) {
        return { kind: "orchestrator", ownerName: orchestrator.title || "Orchestrator" };
      }
      if (orchestrator.members?.some((m) => m.sessionId === session.id)) {
        return {
          kind: "orchestrator",
          ownerName: orchestrator.title || "Orchestrator",
          ownerSessionId:
            orchestrator.leadSessionId && orchestrator.leadSessionId !== session.id
              ? orchestrator.leadSessionId
              : undefined,
        };
      }
    }
    if (session.botId) {
      const bot = bots.find((b) => b.id === session.botId);
      if (bot) {
        return {
          kind: "bot",
          ownerName: bot.name,
          ownerSessionId: bot.sessionId && bot.sessionId !== session.id ? bot.sessionId : undefined,
          color: bot.color,
        };
      }
      return { kind: "bot", ownerName: "Bot" };
    }
    if (session.createdBy === "bot" || session.createdBy === "orchestrator") {
      return {
        kind: session.createdBy,
        ownerName: session.createdBy === "bot" ? "Bot" : "Orchestrator",
      };
    }
    return null;
  }, [lock, botsData, orchestrators, session.id, session.botId, session.createdBy]);

  const managed = backendManager !== undefined ? backendManager : inferredManager;
  const pinned = !!session.pinned;
  const showWorktree = !!project && isSessionWorktree(session.cwd, project.path);
  const { data: gitData } = useGitStatus(showWorktree ? session.cwd : "");
  const git = gitData as { isRepo?: boolean; dirty?: boolean; branch?: string } | undefined;
  const openInPane = openInPaneProp ?? openInTree;
  const accent = project ? projectAccent(project.color) : undefined;

  // Open rows drag too: a pane drop moves them, a row drop reorders.
  const canDrag = true;
  const [dropMark, setDropMark] = useState<"before" | "after" | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(session.name);
  const [dragging, setDragging] = useState(false);
  const rowActive = useUI((s) => s.gitPanel?.paneId === `session:${session.id}`);
  const draggedRef = useRef(false);
  const pendingRename = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(session.name);
  }, [session.name, editing]);

  // A drag can end without a leave on this row; the mark goes with it.
  useEffect(() => {
    if (!dropMark) return;
    return subscribeSessionDrag(() => {
      if (!isSessionDragActive()) setDropMark(null);
    });
  }, [dropMark]);

  useEffect(() => {
    const onRename = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== session.id) return;
      if (managed) return;
      setDraft(session.name);
      setEditing(true);
    };
    window.addEventListener(RENAME_SESSION_EVENT, onRename);
    return () => window.removeEventListener(RENAME_SESSION_EVENT, onRename);
  }, [session.id, session.name, managed]);

  /** Mark rename; actual edit mode starts in onCloseAutoFocus so autoFocus wins. */
  const queueRename = () => {
    pendingRename.current = true;
  };

  const onMenuCloseAutoFocus = (e: Event) => {
    if (pendingRename.current) {
      e.preventDefault();
      pendingRename.current = false;
      setDraft(session.name);
      setEditing(true);
      return;
    }
    e.preventDefault();
  };

  const commit = () => {
    setEditing(false);
    void renameSession(session.id, draft);
  };

  const nested = depth > 0;
  const hasFold = foldable > 0 && !!onToggleFold;
  const sidebarNow = useSidebarNow();
  const live = isLiveAgentStatus(anim);
  const detail = sessionStatusDetail(anim, notice, { failed, background });
  const lastActive = activityAt || (session.createdAt ? Date.parse(session.createdAt) : 0);
  const age = formatAge(lastActive, sidebarNow);
  const isChat = session.view === "chat";
  // Bulk actions show when this row is part of a multi-selection.
  const bulkCount = selected ? selectedCount : 0;

  const onDragStart = (e: DragEvent) => {
    if (editing || !canDrag) {
      e.preventDefault();
      return;
    }
    draggedRef.current = true;
    beginSessionDrag(session.id);
    e.dataTransfer.setData(SESSION_DRAG_MIME, session.id);
    e.dataTransfer.setData("text/plain", `qterm-session:${session.id}`);
    e.dataTransfer.effectAllowed = "move";
    setDragging(true);
  };

  const onDragEnd = () => {
    if (!canDrag) return;
    finishSessionDragFromPoint(session.id);
    setDragging(false);
    setDropMark(null);
    window.setTimeout(() => {
      draggedRef.current = false;
    }, 0);
  };

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (!open) return;
        dismissExclusiveMenus();
        void refreshHistoryAgents();
        void SessionManager(session.id)
          .then((mgr) => {
            if (!mgr) {
              setBackendManager(null);
              return;
            }
            setBackendManager({
              kind: mgr.kind,
              ownerName: mgr.ownerName || (mgr.kind === "bot" ? "Bot" : "Orchestrator"),
              ownerSessionId:
                mgr.ownerSessionId && mgr.ownerSessionId !== session.id
                  ? mgr.ownerSessionId
                  : undefined,
              color: inferredManager?.color,
            });
          })
          .catch(() => {
            // Keep inferred manager on error.
          });
      }}
    >
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group/row group relative flex min-h-8 w-full min-w-0 items-center rounded-md text-xs leading-tight text-muted-foreground transition-colors hover:text-foreground",
            openInPane && !focused && "text-foreground/85 hover:text-foreground",
            focused && "bg-primary/10 font-medium text-foreground",
            selected && !focused && "bg-primary/20 text-foreground",
            rowActive && !focused && "text-foreground",
            // What the agent needs from the user is said in the text colour.
            statusTextClass(statusOfAnim(anim)),
            dragging && "opacity-50",
            "sidebar-row-in"
          )}
          style={depth > 0 ? { paddingLeft: depth * INDENT_PX } : undefined}
          data-session-row={session.id}
          data-foldable={hasFold ? "" : undefined}
          onDragOver={(e) => {
            const dragged = getActiveSessionDragId();
            if (!dragged || !canReorderOnto(dragged, session.id)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            trackSessionDragPoint(e.clientX, e.clientY);
            const place = rowDropPlace(viewportRect(e.currentTarget), e.clientY);
            if (place !== dropMark) setDropMark(place);
          }}
          onDragLeave={(e) => {
            if (e.currentTarget.contains(e.relatedTarget as Node)) return;
            setDropMark(null);
          }}
          onDrop={(e) => {
            const dragged = getActiveSessionDragId();
            setDropMark(null);
            if (!dragged || !canReorderOnto(dragged, session.id)) return;
            e.preventDefault();
            markSessionDropHandled();
            void reorderSessionDrop(
              dragged,
              session.id,
              rowDropPlace(viewportRect(e.currentTarget), e.clientY)
            );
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
          <SessionNestingGuides
            depth={depth}
            trail={trail}
            hasDisclosure={hasFold}
            trunkElbow={trunkElbow}
          />
          {hasFold ? (
            <SessionDisclosure
              depth={depth}
              expanded={!folded}
              count={foldable}
              onToggle={() => onToggleFold?.(session.id)}
            />
          ) : null}
          <div
            role="button"
            tabIndex={0}
            data-nav-row=""
            draggable={canDrag && !editing}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2 px-3 py-1 text-left",
              !managed && !editing && "group-hover/row:pr-9",
              NAV_ROW_FOCUS,
              canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
            )}
            onClick={(e) => {
              if (editing || draggedRef.current) return;
              if (e.metaKey || e.ctrlKey) {
                selectSession(session.id, { additive: true });
                return;
              }
              if (e.shiftKey) {
                selectSession(session.id, {
                  rangeTo: getSelectionAnchor() || uiStore.get().focusedSessionId || session.id,
                });
                return;
              }
              selectSession(session.id);
              setSelectionAnchor(session.id);
              void focusSession(session.id, { mode: "preview" });
            }}
            onDoubleClick={(e) => {
              if (editing || draggedRef.current) return;
              if (isPreview) {
                e.preventDefault();
                e.stopPropagation();
                promotePreviewSession(session.id);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (!editing && !draggedRef.current) {
                  selectSession(session.id);
                  void focusSession(session.id);
                }
              }
            }}
          >
            <span
              className={cn(
                "flex shrink-0 items-center justify-center transition-opacity",
                nested ? "size-3" : "size-3.5",
                hasFold && "group-hover/row:opacity-0"
              )}
            >
              <AgentMark
                agent={agent}
                state={anim}
                side="right"
                iconClassName={nested ? "size-3" : "size-3.5"}
                orbSize={nested ? 16 : 20}
                orbColor={accent}
                label={detail || undefined}
              />
            </span>
            <span className={cn("flex min-w-0 flex-1", projectLine ? "flex-col" : "items-center")}>
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                {pinned ? (
                  <Pin className="size-3 shrink-0 rotate-45 text-primary/70" aria-label="Pinned" />
                ) : null}
                {editing ? (
                  <input
                    autoFocus
                    value={draft}
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={() => commit()}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === "Enter") {
                        e.preventDefault();
                        commit();
                      }
                      if (e.key === "Escape") {
                        e.preventDefault();
                        setDraft(session.name);
                        setEditing(false);
                      }
                    }}
                    className="box-border h-5 min-w-0 flex-1 bg-transparent px-0 text-[13px] leading-5 text-sidebar-foreground outline-none"
                  />
                ) : (
                  <SessionFlowTitle
                    name={session.name}
                    className={cn(nested && "text-[11.5px]", isPreview && "italic")}
                    title={sessionRowTitle(session.name, detail)}
                    onDoubleClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      if (isPreview) {
                        promotePreviewSession(session.id);
                        return;
                      }
                      if (managed) return;
                      setDraft(session.name);
                      setEditing(true);
                    }}
                  />
                )}
                {managed ? (
                  <Lock
                    className="size-3 shrink-0 text-muted-foreground/70"
                    style={managed.color ? { color: managed.color } : undefined}
                    aria-label={`Managed by ${managed.ownerName}`}
                  >
                    <title>{`Managed by ${managed.ownerName}`}</title>
                  </Lock>
                ) : null}
                <SessionPullRequestMark session={session} />
                {/* The orb already says the session is live, so its time would only repeat it. */}
                {session.limitResume && !live && !editing ? (
                  <NextRunTail
                    nextRunAt={session.limitResume.at}
                    now={sidebarNow}
                    hidden={rowActive}
                    hideOnHover={!managed}
                    title={`Usage limit reached · continues ${formatTime(session.limitResume.at, sidebarNow)}`}
                  />
                ) : schedule?.enabled && !live && !editing ? (
                  <NextRunTail
                    nextRunAt={schedule.nextRunAt}
                    now={sidebarNow}
                    hidden={rowActive}
                    hideOnHover={!managed}
                    title={`${schedule.name} · ${timingLabel(schedule.timing)} · next ${formatRunTimestamp(schedule.nextRunAt, sidebarNow)}`}
                  />
                ) : age && !live && !editing ? (
                  <span
                    className={cn(
                      "min-w-5 shrink-0 text-right text-[10.5px] font-normal tabular-nums text-muted-foreground/40 transition-opacity duration-150 ease-out",
                      !managed && "group-hover/row:hidden",
                      rowActive && "opacity-0"
                    )}
                    title={`Last active ${formatTime(lastActive, sidebarNow)}`}
                  >
                    {age}
                  </span>
                ) : null}
              </span>
              {projectLine ? <SessionProjectLine line={projectLine} /> : null}
            </span>
          </div>

          {managed || editing ? null : (
            <WithTooltip label="Archive">
              <button
                type="button"
                tabIndex={-1}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  void archiveSession(session.id);
                }}
                aria-label="Archive session"
                className="pointer-events-none absolute right-3 top-1/2 z-10 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity duration-150 ease-out hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100"
              >
                <Archive className="size-3" />
              </button>
            </WithTooltip>
          )}
          {showWorktree && project ? (
            <GitToolkitPopover
              projectId={project.id}
              path={session.cwd}
              projectName={project.name}
              paneId={`session:${session.id}`}
              side="right"
            />
          ) : null}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[16rem]" onCloseAutoFocus={onMenuCloseAutoFocus}>
        {!managed ? (
          <ContextMenuItem shortcut={TerminalShortcuts.rename.label} onSelect={queueRename}>
            <Pencil className="size-3.5 opacity-70" />
            Rename…
          </ContextMenuItem>
        ) : null}
        {showWorktree && project ? (
          <ContextMenuItem
            shortcut={ProjectShortcuts.gitToolkit.label}
            onClick={() =>
              void openGitToolkitAt(
                { projectId: project.id, paneId: `session:${session.id}`, view: "main" },
                session.id
              )
            }
          >
            <GitMenuLabel branch={git?.branch} />
          </ContextMenuItem>
        ) : null}
        <ContextMenuItem onClick={() => void toggleSessionPin(session.id)}>
          <Pin className={cn("size-3.5 opacity-70", pinned && "fill-current")} />
          {pinned ? "Unpin session" : "Pin session"}
        </ContextMenuItem>
        <ContextMenuItem onClick={() => void undockSession(session.id)}>
          <PanelLeftClose className="size-3.5 opacity-70" />
          Open in window
        </ContextMenuItem>
        {!managed && (session.kind === "agent" || session.adapterId || session.agentCli) ? (
          <>
            <ContextMenuItem onClick={() => void forkSession(session.id)}>
              <GitFork className="size-3.5 opacity-70" />
              Fork session
            </ContextMenuItem>
            <HandoffContextSubmenu sourceId={session.id} />
            <ContextMenuItem
              onClick={() => {
                window.dispatchEvent(
                  new CustomEvent("qterm:schedule-session", {
                    detail: {
                      sessionId: session.id,
                      projectId: session.projectId,
                      scheduleId: schedule?.id,
                    },
                  })
                );
              }}
            >
              <CalendarClock className="size-3.5 opacity-70" />
              {schedule ? "Edit schedule…" : "Schedule this session…"}
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => void switchSessionView(session.id, isChat ? "cli" : "chat")}
            >
              {isChat ? (
                <SquareTerminal className="size-3.5 opacity-70" />
              ) : (
                <MessageSquare className="size-3.5 opacity-70" />
              )}
              {isChat ? "Open as CLI" : "Open as chat"}
            </ContextMenuItem>
          </>
        ) : null}
        <ContextMenuItem onClick={() => copySessionLink(session.id)}>
          <Link2 className="size-3.5 opacity-70" />
          Copy link
        </ContextMenuItem>
        <ContextMenuItem onClick={() => copySessionId(session.id)}>
          <Copy className="size-3.5 opacity-70" />
          Copy session ID
        </ContextMenuItem>
        <ContextMenuSeparator />
        {managed ? (
          <>
            <ContextMenuItem disabled>
              <Lock className="size-3.5 opacity-70" />
              Managed by {managed.ownerName}
            </ContextMenuItem>
            {managed.ownerSessionId && managed.ownerSessionId !== session.id ? (
              <ContextMenuItem onClick={() => void focusSession(managed.ownerSessionId!)}>
                <ArrowUpRight className="size-3.5 opacity-70" />
                Open {managed.ownerName}
              </ContextMenuItem>
            ) : null}
            <ContextMenuItem
              shortcut={TerminalShortcuts.close.label}
              onClick={() => void closeSessionPanes(session.id)}
            >
              <X className="size-3.5 opacity-70" />
              Close
            </ContextMenuItem>
          </>
        ) : (
          <>
            <ContextMenuItem
              shortcut={TerminalShortcuts.close.label}
              onClick={() => void closeSessionPanes(session.id)}
            >
              <X className="size-3.5 opacity-70" />
              Close
            </ContextMenuItem>
            <ContextMenuItem onClick={() => void archiveSession(session.id)}>
              <Archive className="size-3.5 opacity-70" />
              Remove from sidebar
            </ContextMenuItem>
            <ContextMenuItem
              shortcut={TerminalShortcuts.delete.label}
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
              onClick={() => requestDeleteSession(session.id)}
            >
              <Trash2 className="size-3.5 opacity-70" />
              Delete permanently
            </ContextMenuItem>
            {hasHistory ? (
              <ContextMenuItem
                className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                onClick={() => void requestDeleteWithHistory(session)}
              >
                <Trash2 className="size-3.5 opacity-70" />
                Delete session & history
              </ContextMenuItem>
            ) : null}
            {bulkCount > 1 ? (
              <>
                <ContextMenuSeparator />
                <ContextMenuItem onClick={() => void archiveSelectedSessions()}>
                  <Archive className="size-3.5 opacity-70" />
                  Remove {bulkCount} from sidebar
                </ContextMenuItem>
                <ContextMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onClick={() => void requestDeleteSelectedSessions()}
                >
                  <Trash2 className="size-3.5 opacity-70" />
                  Delete {bulkCount} permanently
                </ContextMenuItem>
                <ContextMenuItem
                  className="text-destructive focus:bg-destructive/10 focus:text-destructive"
                  onClick={() => {
                    const ids = new Set(uiStore.get().selectedSessionIds);
                    void requestBulkDelete(
                      uiStore.get().sessions.filter((s) => ids.has(s.id)),
                      { archived: false, withHistory: true }
                    );
                  }}
                >
                  <Trash2 className="size-3.5 opacity-70" />
                  Delete {bulkCount} & history
                </ContextMenuItem>
              </>
            ) : null}
          </>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
