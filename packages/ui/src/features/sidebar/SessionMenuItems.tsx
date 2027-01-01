import { useEffect, useState } from "react";
import {
  AppWindow,
  Archive,
  ArrowUpRight,
  CalendarClock,
  Copy,
  GitBranch,
  GitFork,
  Link,
  MessagesSquare,
  Pencil,
  Pin,
  PinOff,
  SquareTerminal,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { GiveBackMenuItem } from "@/features/bots/GiveBackMenuItem";
import { GitMenuLabel, isSessionWorktree, openGitToolkitAt } from "@/features/git";
import { HandoffContextSubmenu } from "@/features/handoff";
import { MachineAwayMenuItems } from "@/features/machines";
import { undockSession } from "@/features/panels";
import { switchSessionView } from "@/features/panes/switchSessionView";
import { useSessionViewLocked } from "@/features/panes/viewLock";
import { useAwayMachine } from "@/lib/machines";
import { machineOfPath } from "@/lib/machineNames";
import { ProjectShortcuts, TerminalShortcuts } from "@/lib/menuShortcuts";
import { closeSessionPanes, requestDeleteSession } from "@/lib/panes";
import { archiveSession, forkSession } from "@/lib/sessionArchive";
import { requestDeleteWithHistory, useHasAgentHistory } from "@/lib/sessionHistoryDelete";
import { toggleSessionPin } from "@/lib/sessionPin";
import { focusSession } from "@/lib/sessions";
import { useGitStatus } from "@/queries";
import { useUI, type SessionInfo } from "@/store/ui";
import { SessionManager } from "../../../wailsjs/go/main/App";
import { useSessionLock, useSessionSchedule } from "./SessionLocks";

const copy = (text: string, done: string, description?: string) =>
  void navigator.clipboard?.writeText(text).then(
    () => toast.success(done, { description }),
    () => toast.error("Could not copy")
  );

type Manager = { kind: string; ownerName: string; ownerSessionId?: string };

/** What the app says manages a session. Undefined until it answers; null when it is the user's. */
function useManager(sessionId: string): Manager | null | undefined {
  const [manager, setManager] = useState<Manager | null>();
  useEffect(() => {
    let alive = true;
    void SessionManager(sessionId)
      .then((m) => alive && setManager(m ?? null))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [sessionId]);
  return manager;
}

/** One session's menu. A bot's or a team's keeps what is safe, and the way to whoever runs it. */
export function SessionMenuItems({ session, onRename }: { session: SessionInfo; onRename: () => void }) {
  const { id, projectId } = session;
  const lock = useSessionLock(session);
  const answered = useManager(id);
  const manager: Manager | null =
    answered !== undefined
      ? answered && { ...answered, ownerName: answered.ownerName || lock?.owner || "a bot" }
      : lock
        ? { kind: lock.kind, ownerName: lock.owner, ownerSessionId: lock.ownerSessionId }
        : null;
  const owner = manager?.ownerSessionId && manager.ownerSessionId !== id ? manager.ownerSessionId : null;
  const schedule = useSessionSchedule(id);
  const hasHistory = useHasAgentHistory(session);
  const viewLocked = useSessionViewLocked(id);
  const project = useUI((s) => s.projects.find((p) => p.id === projectId));
  const inWorktree = !!project && isSessionWorktree(session.cwd, project.path);
  const { data: git } = useGitStatus(inWorktree ? session.cwd : "");
  const isAgent = session.kind === "agent" || !!session.adapterId || !!session.agentCli;
  const isChat = session.view === "chat";
  const away = useAwayMachine(machineOfPath(session.cwd));
  const noun = isAgent ? "session" : "terminal";

  const link = `qterm://session/${id}`;
  const copies = (
    <>
      <ContextMenuItem onClick={() => copy(link, "Link copied", link)}>
        <Link className="size-3.5" />
        Copy link
      </ContextMenuItem>
      <ContextMenuItem onClick={() => copy(id, "Session ID copied")}>
        <Copy className="size-3.5" />
        Copy session ID
      </ContextMenuItem>
    </>
  );
  const closeTab = (
    <ContextMenuItem shortcut={TerminalShortcuts.close.label} onClick={() => void closeSessionPanes(id)}>
      <X className="size-3.5" />
      Close tab
    </ContextMenuItem>
  );
  if (away) {
    return (
      <>
        <MachineAwayMenuItems machine={away} />
        <ContextMenuSeparator />
        {copies}
        <ContextMenuSeparator />
        {closeTab}
      </>
    );
  }
  return (
    <>
      {manager ? (
        <>
          <div className="px-2 py-1 text-meta text-muted-foreground">Managed by “{manager.ownerName}”</div>
          {owner ? (
            <ContextMenuItem onClick={() => void focusSession(owner)}>
              <ArrowUpRight className="size-3.5" />
              <span className="truncate">Open {manager.ownerName}</span>
            </ContextMenuItem>
          ) : null}
        </>
      ) : null}
      {/* A team member's place is under its team. */}
      {manager?.kind === "orchestrator" ? null : (
        <ContextMenuItem onClick={() => void toggleSessionPin(id)}>
          {session.pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
          {session.pinned ? "Unpin from top" : "Pin to top"}
        </ContextMenuItem>
      )}
      {manager ? null : (
        <ContextMenuItem shortcut={TerminalShortcuts.rename.label} onSelect={onRename}>
          <Pencil className="size-3.5" />
          Rename {noun}
        </ContextMenuItem>
      )}
      <ContextMenuSeparator />
      {copies}
      <ContextMenuSeparator />
      {inWorktree && project ? (
        <ContextMenuItem
          shortcut={ProjectShortcuts.gitToolkit.label}
          onClick={() => void openGitToolkitAt({ projectId: project.id, paneId: `session:${id}`, view: "main" }, id)}
        >
          <GitBranch className="size-3.5" />
          <GitMenuLabel branch={(git as { branch?: string } | undefined)?.branch} />
        </ContextMenuItem>
      ) : null}
      {isAgent && manager?.kind !== "orchestrator" ? (
        <ContextMenuItem onClick={() => void forkSession(id)}>
          <GitFork className="size-3.5" />
          Fork session
        </ContextMenuItem>
      ) : null}
      {isAgent && !manager ? (
        <>
          <HandoffContextSubmenu sourceId={id} />
          <ContextMenuItem
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent("qterm:schedule-session", {
                  detail: { sessionId: id, projectId, scheduleId: schedule?.id },
                })
              )
            }
          >
            <CalendarClock className="size-3.5" />
            {schedule ? "Edit schedule" : "Schedule this session"}
          </ContextMenuItem>
          {viewLocked ? null : (
            <ContextMenuItem onClick={() => void switchSessionView(id, isChat ? "cli" : "chat")}>
              {isChat ? <SquareTerminal className="size-3.5" /> : <MessagesSquare className="size-3.5" />}
              {isChat ? "Open as CLI" : "Open as chat"}
            </ContextMenuItem>
          )}
        </>
      ) : null}
      <ContextMenuItem onClick={() => void undockSession(id)}>
        <AppWindow className="size-3.5" />
        Open in new window
      </ContextMenuItem>
      {closeTab}
      {manager ? null : (
        <>
          <ContextMenuSeparator />
          <GiveBackMenuItem sessionId={id} />
          <ContextMenuItem onClick={() => void archiveSession(id)}>
            <Archive className="size-3.5" />
            Archive {noun}
          </ContextMenuItem>
          <ContextMenuSeparator />
          <ContextMenuItem
            tone="danger"
            shortcut={TerminalShortcuts.delete.label}
            onClick={() => void requestDeleteSession(id)}
          >
            <Trash2 className="size-3.5" />
            Delete {noun}
          </ContextMenuItem>
          {hasHistory ? (
            <ContextMenuItem tone="danger" onClick={() => void requestDeleteWithHistory(session)}>
              <Trash2 className="size-3.5" />
              Delete session & history
            </ContextMenuItem>
          ) : null}
        </>
      )}
    </>
  );
}
