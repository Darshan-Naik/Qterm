import { memo, useEffect, useRef, useState, type DragEvent, type MouseEvent } from "react";
import { Archive, Pin } from "lucide-react";
import { RENAME_SESSION_EVENT } from "@/features/panes/PaneTitle";
import { TouchMenuButton } from "@/components/ui/touch-menu-button";
import { isTouch } from "@/lib/narrow";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { inkOf, projectAccent } from "@/lib/projectColors";
import { archiveSession } from "@/lib/sessionArchive";
import {
  SESSION_DRAG_MIME,
  afterSessionDrag,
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
import { machineOfPath } from "@/lib/machineNames";
import { useAwayMachine } from "@/lib/machines";
import { renameSession } from "@/lib/sessionRename";
import { focusSession, promotePreviewSession } from "@/lib/sessions";
import { selectOnClick, startSelectionAt } from "@/lib/sessionSelection";
import { backgroundDetail } from "@/lib/sessionStates";
import { cn } from "@/lib/utils";
import { viewportRect } from "@/lib/viewportRect";
import { useUI, type SessionInfo } from "@/store/ui";
import { AgentMark } from "./AgentMark";
import { isLiveAgentStatus } from "./AgentStatusOrb";
import { ROW_ACTION, rowLook } from "./rowLook";
import { openRowMenu, useRowMenuOpen } from "./rowMenu";
import { SessionDisclosure } from "./SessionDisclosure";
import { LockMark } from "@/features/managed/LockMark";
import { useSessionLock } from "./SessionLocks";
import { SessionNameField } from "./SessionNameField";
import { SessionNestingGuides } from "./SessionNestingGuides";
import { SessionProjectLine, type ProjectLineInfo } from "./SessionProjectLine";
import { SessionPullRequestMark } from "./SessionPullRequestMark";
import { SessionRowTail } from "./SessionRowTail";
import { sessionRowTitle, sessionStatusDetail, statusOfSession } from "./sidebarStatus";
import { INDENT_PX } from "./treeGeometry";

type SessionRowProps = {
  session: SessionInfo;
  /** Shown in a pane now, in front or behind another tab. */
  openInPane: boolean;
  /** Nesting level for sub-sessions under a parent. */
  depth?: number;
  /** Per level on the path to this row: true where that level has a later sibling. */
  trail?: readonly boolean[];
  /** Number of sub-sessions; non-zero rows get a fold triangle. */
  foldable?: number;
  folded?: boolean;
  onToggleFold?: (sessionId: string) => void;
  /** Names the row's project in lists that span several. */
  projectLine?: ProjectLineInfo;
};

const NO_TRAIL: readonly boolean[] = [];

/** The list makes these two afresh each time; what they say is what counts. */
function sameRow(a: SessionRowProps, b: SessionRowProps): boolean {
  return (
    a.session === b.session &&
    a.openInPane === b.openInPane &&
    a.depth === b.depth &&
    a.foldable === b.foldable &&
    a.folded === b.folded &&
    a.onToggleFold === b.onToggleFold &&
    a.projectLine?.label === b.projectLine?.label &&
    a.projectLine?.color === b.projectLine?.color &&
    (a.trail ?? NO_TRAIL).join() === (b.trail ?? NO_TRAIL).join()
  );
}

/**
 * One session in the sidebar. It follows its own status in the store and is
 * drawn again only for that, never for another session's; its menu is the one
 * all rows share (rowMenu).
 */
export const SessionRow = memo(function SessionRow({
  session,
  openInPane,
  depth = 0,
  trail = NO_TRAIL,
  foldable = 0,
  folded = false,
  onToggleFold,
  projectLine,
}: SessionRowProps) {
  const { id } = session;
  const focused = useUI((s) => s.focusedSessionId === id);
  const isPreview = useUI((s) => s.previewSessionId === id);
  const selected = useUI((s) => s.selection.scope === "live" && s.selection.ids.includes(id));
  const project = useUI((s) => s.projects.find((p) => p.id === session.projectId));
  const anim = useUI((s) => s.paneAnimations[id] || "none");
  const agent = useUI((s) => s.sessionAgents[id] || session.adapterId || session.agentCli || "");
  const notice = useUI((s) => s.sessionNotices[id] || "");
  const failed = useUI((s) => !!s.sessionStates[id]?.failed);
  const background = useUI((s) => backgroundDetail(s.sessionStates[id]));
  const menuOpen = useRowMenuOpen("session", id);
  const lock = useSessionLock(session);
  const away = !!useAwayMachine(machineOfPath(session.cwd));
  // Somebody else's to change, or out of reach.
  const fixed = !!lock || away;

  const [dropMark, setDropMark] = useState<"before" | "after" | null>(null);
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(false);
  const draggedRef = useRef(false);

  // A drag can end without a leave on this row; the mark goes with it.
  useEffect(() => {
    if (!dropMark) return;
    return subscribeSessionDrag(() => {
      if (!isSessionDragActive()) setDropMark(null);
    });
  }, [dropMark]);

  useEffect(() => {
    if (fixed) return;
    const onRename = (e: Event) => {
      if ((e as CustomEvent<string>).detail === id) setEditing(true);
    };
    window.addEventListener(RENAME_SESSION_EVENT, onRename);
    return () => window.removeEventListener(RENAME_SESSION_EVENT, onRename);
  }, [id, fixed]);

  const nested = depth > 0;
  const hasFold = foldable > 0 && !!onToggleFold;
  const detail = sessionStatusDetail(anim, notice, { failed, background });
  const status = statusOfSession(anim, failed);
  const live = isLiveAgentStatus(anim) || status === "failed";

  const onDragStart = (e: DragEvent) => {
    if (editing) {
      e.preventDefault();
      return;
    }
    draggedRef.current = true;
    beginSessionDrag(id);
    e.dataTransfer.setData(SESSION_DRAG_MIME, id);
    e.dataTransfer.setData("text/plain", `qterm-session:${id}`);
    e.dataTransfer.effectAllowed = "move";
    setDragging(true);
  };
  const onDragEnd = () => {
    finishSessionDragFromPoint(id);
    setDragging(false);
    setDropMark(null);
    window.setTimeout(() => {
      draggedRef.current = false;
    }, 0);
  };
  /** The row being dragged, when it can be put beside this one. */
  const reorderable = () => {
    const dragged = getActiveSessionDragId();
    return dragged && canReorderOnto(dragged, id) ? dragged : null;
  };

  const onClick = (e: MouseEvent) => {
    if (editing || draggedRef.current) return;
    if (!lock && selectOnClick(e, "live", id)) return;
    startSelectionAt("live", id);
    // ⌘-click on one that can't be selected opens it to stay.
    void focusSession(id, { mode: e.metaKey || e.ctrlKey ? "pinned" : "preview" });
  };

  return (
    <div
      className={cn(
        "group/row relative flex min-h-8 pointer-coarse:min-h-11 w-full min-w-0 items-center rounded-md",
        rowLook({ active: focused, open: openInPane, selected, menuOpen, status }),
        dragging && "opacity-50",
        away && !focused && "opacity-55"
      )}
      style={nested ? { paddingLeft: depth * INDENT_PX } : undefined}
      data-session-row={id}
      data-managed={lock ? "" : undefined}
      onContextMenu={(e) => openRowMenu(e, "session", id)}
      onDragOver={(e) => {
        if (!reorderable()) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        trackSessionDragPoint(e.clientX, e.clientY);
        setDropMark(rowDropPlace(viewportRect(e.currentTarget), e.clientY));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropMark(null);
      }}
      onDrop={(e) => {
        const dragged = reorderable();
        setDropMark(null);
        if (!dragged) return;
        e.preventDefault();
        markSessionDropHandled();
        const place = rowDropPlace(viewportRect(e.currentTarget), e.clientY);
        afterSessionDrag(() => void reorderSessionDrop(dragged, id, place));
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
      <SessionNestingGuides depth={depth} trail={trail} hasDisclosure={hasFold} />
      {hasFold ? (
        <SessionDisclosure depth={depth} expanded={!folded} count={foldable} onToggle={() => onToggleFold(id)} />
      ) : null}
      <div
        role="button"
        tabIndex={0}
        data-nav-row=""
        // Holding a finger on it is for its menu.
        draggable={!editing && !isTouch()}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-3 py-1 text-left pointer-coarse:self-stretch pointer-coarse:pr-0", NAV_ROW_FOCUS)}
        onClick={onClick}
        onDoubleClick={() => {
          if (!editing && isPreview) promotePreviewSession(id);
        }}
        onKeyDown={(e) => {
          if (editing || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          void focusSession(id);
        }}
      >
        <span
          className={cn(
            "flex shrink-0 items-center justify-center transition-opacity",
            nested ? "size-3" : "size-3.5",
            hasFold && "group-hover/row:opacity-0 pointer-coarse:opacity-0"
          )}
        >
          <AgentMark
            agent={agent}
            state={anim}
            failed={status === "failed"}
            side="right"
            iconClassName={nested ? "size-3" : "size-3.5"}
            orbSize={nested ? 16 : 20}
            orbColor={project ? projectAccent(project.color) : undefined}
            label={detail || undefined}
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex min-w-0 items-center gap-1.5">
            {session.pinned ? (
              <Pin className="size-3 shrink-0 rotate-45 text-primary/70" aria-label="Pinned" />
            ) : null}
            {editing ? (
              <SessionNameField
                name={session.name}
                onDone={(name) => {
                  setEditing(false);
                  if (name !== null) void renameSession(id, name);
                }}
              />
            ) : (
              <span
                className={cn("min-w-0 flex-1 truncate", isPreview && "pr-0.5 italic")}
                title={sessionRowTitle(session.name, detail)}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (isPreview) promotePreviewSession(id);
                  else if (!fixed) setEditing(true);
                }}
              >
                {session.name}
              </span>
            )}
            {lock ? <LockMark owner={lock.owner} color={lock.color} /> : null}
            <SessionPullRequestMark session={session} />
            {/* The orb already says it is live, so its time would only repeat it. */}
            {live || editing ? null : <SessionRowTail session={session} hideOnHover={!fixed} />}
            {/* Keeps the archive button clear of the name while there is no time to stand on. */}
            {live && !fixed && !editing ? <span aria-hidden className="hidden w-5 shrink-0 group-hover/row:block" /> : null}
          </span>
          {projectLine ? <SessionProjectLine line={projectLine} /> : null}
        </span>
      </div>

      {fixed || editing ? null : (
        <button
          type="button"
          tabIndex={-1}
          title="Archive"
          aria-label={`Archive ${session.name}`}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            void archiveSession(id);
          }}
          className={ROW_ACTION}
        >
          <Archive className="size-3" />
        </button>
      )}
      {editing ? null : <TouchMenuButton label={`Menu for ${session.name}`} />}
    </div>
  );
}, sameRow);
