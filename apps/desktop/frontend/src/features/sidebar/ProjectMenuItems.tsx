import {
  Archive,
  CalendarClock,
  FolderMinus,
  FolderOpen,
  FolderPlus,
  GitBranch,
  Network,
  Pencil,
  Plus,
  SquareTerminal,
  Trash2,
} from "lucide-react";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { openNewOrchestrator } from "@/features/orchestrators";
import { openNewSchedule } from "@/features/schedules";
import { addProjectFolder, removeProjectById, renameProjectById } from "@/lib/menuActions";
import { ProjectShortcuts } from "@/lib/menuShortcuts";
import { requestDeleteProjectSessions } from "@/lib/panes";
import { requestArchiveSessions } from "@/lib/sessionArchive";
import { createAgentChat, createTerminal, isUnbound } from "@/lib/sessions";
import { useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { OpenInFinder } from "../../../wailsjs/go/main/App";
import { NewSessionWithSubmenu } from "./NewSessionWithSubmenu";
import { ProjectColorMenu } from "./ProjectColorMenu";
import { ProjectGroupMenu } from "./ProjectGroupMenu";
import { useProjectSessions } from "./projectSessions";
import { useBotOwnSessionIds, useSessionLocks } from "./SessionLocks";

/** A project's menu, and Home's, which is no folder to rename, colour or remove. */
export function ProjectMenuItems({
  projectId: id,
  onNewWorktree,
  onNewGroup,
}: {
  projectId: string;
  onNewWorktree: () => void;
  onNewGroup: () => void;
}) {
  const project = useUI((s) => s.projects.find((p) => p.id === id));
  const { data: git } = useGitStatus(project?.path);
  const isRepo = !!(git as { isRepo?: boolean } | undefined)?.isRepo;
  const locks = useSessionLocks();
  const botChats = useBotOwnSessionIds();
  const sessions = useProjectSessions(id).filter((s) => !s.background);
  // What "Archive all" takes: the user's own, not the pinned ones.
  const archivable = sessions.filter((s) => !s.pinned && !s.botId && !locks.has(s.id));
  const own = isUnbound(id) ? "" : id;

  return (
    <>
      <ContextMenuItem shortcut={ProjectShortcuts.newTerminal.label} onClick={() => void createAgentChat(id)}>
        <Plus className="size-3.5" />
        New session
      </ContextMenuItem>
      <NewSessionWithSubmenu projectId={id} />
      <ContextMenuItem onClick={() => void createTerminal(id)}>
        <SquareTerminal className="size-3.5" />
        New terminal
      </ContextMenuItem>
      <ContextMenuItem onClick={() => openNewOrchestrator(own)}>
        <Network className="size-3.5" />
        New orchestrator
      </ContextMenuItem>
      <ContextMenuItem onClick={() => openNewSchedule(own)}>
        <CalendarClock className="size-3.5" />
        New schedule
      </ContextMenuItem>
      <ContextMenuSeparator />
      {project ? (
        <>
          <ProjectColorMenu projectId={id} color={project.color} />
          <ContextMenuItem
            shortcut={ProjectShortcuts.rename.label}
            onClick={() => void renameProjectById(id, project.name)}
          >
            <Pencil className="size-3.5" />
            Rename project
          </ContextMenuItem>
          <ProjectGroupMenu projectId={id} groupId={project.groupId} onNewGroup={onNewGroup} />
          {isRepo ? (
            <ContextMenuItem onSelect={onNewWorktree}>
              <GitBranch className="size-3.5" />
              New worktree
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem shortcut={ProjectShortcuts.reveal.label} onClick={() => void OpenInFinder(project.path)}>
            <FolderOpen className="size-3.5" />
            Reveal in Finder
          </ContextMenuItem>
        </>
      ) : null}
      <ContextMenuItem onClick={() => void addProjectFolder()}>
        <FolderPlus className="size-3.5" />
        Add project
      </ContextMenuItem>
      {archivable.length > 0 ? (
        <>
          <ContextMenuSeparator />
          <ContextMenuItem onClick={() => void requestArchiveSessions(archivable, project?.name ?? "Home")}>
            <Archive className="size-3.5" />
            Archive all sessions
          </ContextMenuItem>
        </>
      ) : null}
      {sessions.length > 0 || project ? <ContextMenuSeparator /> : null}
      {sessions.length > 0 ? (
        <ContextMenuItem
          tone="danger"
          onClick={() => void requestDeleteProjectSessions(id, project ? undefined : botChats)}
        >
          <Trash2 className="size-3.5" />
          Delete all sessions
        </ContextMenuItem>
      ) : null}
      {project ? (
        <ContextMenuItem
          tone="danger"
          shortcut={ProjectShortcuts.remove.label}
          onClick={() => void removeProjectById(id)}
        >
          <FolderMinus className="size-3.5" />
          Remove project
        </ContextMenuItem>
      ) : null}
    </>
  );
}
