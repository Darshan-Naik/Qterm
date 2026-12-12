import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  Archive,
  Copy,
  GitFork,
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
import { RenameSession } from "../../../wailsjs/go/main/App";
import { cn } from "@/lib/utils";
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
import { SESSION_DRAG_MIME, beginSessionDrag, finishSessionDragFromPoint } from "@/lib/sessionDrag";
import { ProjectShortcuts, TerminalShortcuts } from "@/lib/menuShortcuts";
import { undockSession } from "@/features/panels";
import { GitMenuLabel, GitToolkitPopover, isSessionWorktree, openGitToolkitAt } from "@/features/git";
import { useGitStatus } from "@/queries";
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

export function SessionRow({
  session,
  openInPane: openInPaneProp,
  depth = 0,
  trail = [],
  foldable = 0,
  folded = false,
  onToggleFold,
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
}) {
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const previewSessionId = useUI((s) => s.previewSessionId);
  const isPreview = previewSessionId === session.id;
  const selected = useUI((s) => s.selectedSessionIds.includes(session.id));
  const openInTree = useUI((s) =>
    openInPaneProp != null ? openInPaneProp : collectSessionIds(s.splitTree).includes(session.id)
  );
  const projects = useUI((s) => s.projects);
  const anim = useUI((s) => s.paneAnimations[session.id] || "none");
  const agent = useUI((s) => s.sessionAgents[session.id] || "");
  const notice = useUI((s) => s.sessionNotices[session.id] || "");
  const activityAt = useUI((s) => s.sessionActivityAt[session.id] || 0);
  const selectedCount = useUI((s) => s.selectedSessionIds.length);
  const lock = useSessionLock(session.id);
  const focused = focusedSessionId === session.id;
  const pinned = !!session.pinned;
  const project = projects.find((p) => p.id === session.projectId);
  const showWorktree = !!project && isSessionWorktree(session.cwd, project.path);
  const { data: gitData } = useGitStatus(showWorktree ? session.cwd : "");
  const git = gitData as { isRepo?: boolean; dirty?: boolean; branch?: string } | undefined;
  const openInPane = openInPaneProp ?? openInTree;
  const accent = project ? projectAccent(project.color) : undefined;

  const canDrag = !openInPane;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(session.name);
  const [dragging, setDragging] = useState(false);
  const rowActive = useUI((s) => s.gitPanel?.paneId === `session:${session.id}`);
  const draggedRef = useRef(false);
  const pendingRename = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(session.name);
  }, [session.name, editing]);

  useEffect(() => {
    const onRename = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== session.id) return;
      setDraft(session.name);
      setEditing(true);
    };
    window.addEventListener(RENAME_SESSION_EVENT, onRename);
    return () => window.removeEventListener(RENAME_SESSION_EVENT, onRename);
  }, [session.id, session.name]);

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

  const commit = async () => {
    const next = draft.trim();
    setEditing(false);
    if (!next || next === session.name) {
      setDraft(session.name);
      return;
    }
    await RenameSession(session.id, next);
    uiStore.set({
      sessions: uiStore.get().sessions.map((s) => (s.id === session.id ? { ...s, name: next } : s)),
    });
  };

  const nested = depth > 0;
  const hasFold = foldable > 0 && !!onToggleFold;
  const sidebarNow = useSidebarNow();
  const live = isLiveAgentStatus(anim);
  const detail = sessionStatusDetail(anim, notice);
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
    window.setTimeout(() => {
      draggedRef.current = false;
    }, 0);
  };

  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) dismissExclusiveMenus();
      }}
    >
      <ContextMenuTrigger asChild>
        <div
          className={cn(
            "group/row group relative flex min-h-8 w-full min-w-0 items-center rounded-md pr-1 text-[12.5px] leading-snug text-muted-foreground transition-colors hover:bg-sidebar-accent/45 hover:text-sidebar-foreground",
            openInPane && !focused && "text-sidebar-foreground/90",
            focused && "bg-primary/12 font-medium text-foreground",
            selected && !focused && "bg-sidebar-accent/55 text-sidebar-foreground",
            rowActive && !focused && "bg-sidebar-accent/45 text-sidebar-foreground",
            // What the agent needs from the user is said in the text colour.
            statusTextClass(statusOfAnim(anim)),
            dragging && "opacity-50",
            "sidebar-row-in"
          )}
          style={depth > 0 ? { paddingLeft: depth * INDENT_PX } : undefined}
          data-session-row={session.id}
          data-foldable={hasFold ? "" : undefined}
        >
          <SessionNestingGuides depth={depth} trail={trail} hasDisclosure={hasFold} />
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
            draggable={canDrag && !editing}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
            className={cn(
              "flex min-w-0 flex-1 items-center gap-2.5 px-2.5 py-1.5 text-left",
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
                  rangeTo: getSelectionAnchor() || focusedSessionId || session.id,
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
                nested ? "size-4" : "size-5",
                hasFold && "group-hover/row:opacity-0"
              )}
            >
              <AgentMark
                agent={agent}
                state={anim}
                side="right"
                iconClassName={nested ? "size-3" : undefined}
                orbSize={nested ? 16 : undefined}
                orbColor={accent}
                label={detail || undefined}
              />
            </span>
            <span className="flex h-5 min-w-0 flex-1 items-center gap-1.5">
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
                  onBlur={() => void commit()}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void commit();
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
                    setDraft(session.name);
                    setEditing(true);
                  }}
                />
              )}
              {lock ? (
                <Lock
                  className="size-3 shrink-0 text-muted-foreground/70"
                  style={lock.color ? { color: lock.color } : undefined}
                  aria-label={`Managed by ${lock.owner}`}
                >
                  <title>{`Managed by ${lock.owner}`}</title>
                </Lock>
              ) : null}
              <SessionPullRequestMark session={session} />
              {/* The orb already says the session is live, so its time would only repeat it. */}
              {age && !live && !editing ? (
                <span
                  className={cn(
                    "min-w-5 shrink-0 text-right text-[10.5px] font-normal tabular-nums text-muted-foreground/40 transition-opacity delay-150 duration-200 ease-out group-hover/row:opacity-0 group-focus-within/row:opacity-0",
                    rowActive && "opacity-0"
                  )}
                  title={`Last active ${formatTime(lastActive, sidebarNow)}`}
                >
                  {age}
                </span>
              ) : null}
            </span>
          </div>

          {lock ? null : (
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
                className="pointer-events-none absolute right-2 top-1/2 z-10 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity delay-150 duration-200 ease-out hover:text-foreground focus-visible:pointer-events-auto focus-visible:opacity-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100"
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
        <ContextMenuItem shortcut={TerminalShortcuts.rename.label} onSelect={queueRename}>
          <Pencil className="size-3.5 opacity-70" />
          Rename…
        </ContextMenuItem>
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
        {session.kind === "agent" || session.adapterId || session.agentCli ? (
          <>
            <ContextMenuItem onClick={() => void forkSession(session.id)}>
              <GitFork className="size-3.5 opacity-70" />
              Fork session
            </ContextMenuItem>
            <HandoffContextSubmenu sourceId={session.id} />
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
        <ContextMenuItem onClick={() => copySessionId(session.id)}>
          <Copy className="size-3.5 opacity-70" />
          Copy session ID
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          shortcut={TerminalShortcuts.close.label}
          onClick={() => void closeSessionPanes(session.id)}
        >
          <X className="size-3.5 opacity-70" />
          Close
        </ContextMenuItem>
        <ContextMenuItem onClick={() => void archiveSession(session.id)}>
          <Archive className="size-3.5 opacity-70" />
          Archive
        </ContextMenuItem>
        <ContextMenuItem
          shortcut={TerminalShortcuts.delete.label}
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={() => requestDeleteSession(session.id)}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete session and history
        </ContextMenuItem>
        {bulkCount > 1 ? (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => void archiveSelectedSessions()}>
              <Archive className="size-3.5 opacity-70" />
              Archive {bulkCount} sessions
            </ContextMenuItem>
            <ContextMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
              onClick={() => void requestDeleteSelectedSessions()}
            >
              <Trash2 className="size-3.5 opacity-70" />
              Delete {bulkCount} sessions
            </ContextMenuItem>
          </>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
