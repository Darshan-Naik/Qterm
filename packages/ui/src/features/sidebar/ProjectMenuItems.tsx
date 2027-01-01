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
import { MachineAwayMenuItems, openMachineFolder } from "@/features/machines";
import { openNewOrchestrator } from "@/features/orchestrators";
import { openNewSchedule } from "@/features/schedules";
import { useAwayMachine } from "@/lib/machines";
import { isMachineHome, machineOfPath } from "@/lib/machineNames";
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
  // On another machine there is no Finder, and its projects stay listed under it.
  const machineId = machineOfPath(project?.path);
  const away = useAwayMachine(machineId);
  const named = project && !isMachineHome(id) ? project : undefined;

  if (away) return <MachineAwayMenuItems machine={away} />;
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
      {machineId ? null : (
        <>
          <ContextMenuItem onClick={() => openNewOrchestrator(own)}>
            <Network className="size-3.5" />
            New orchestrator
          </ContextMenuItem>
          <ContextMenuItem onClick={() => openNewSchedule(own)}>
            <CalendarClock className="size-3.5" />
            New schedule
          </ContextMenuItem>
        </>
      )}
      <ContextMenuSeparator />
      {named ? (
        <>
          <ProjectColorMenu projectId={id} color={named.color} />
          <ContextMenuItem
            shortcut={ProjectShortcuts.rename.label}
            onClick={() => void renameProjectById(id, named.name)}
          >
            <Pencil className="size-3.5" />
            Rename project
          </ContextMenuItem>
          {machineId ? null : <ProjectGroupMenu projectId={id} groupId={named.groupId} onNewGroup={onNewGroup} />}
          {isRepo ? (
            <ContextMenuItem onSelect={onNewWorktree}>
              <GitBranch className="size-3.5" />
              New worktree
            </ContextMenuItem>
          ) : null}
          {machineId ? null : (
            <ContextMenuItem shortcut={ProjectShortcuts.reveal.label} onClick={() => void OpenInFinder(named.path)}>
              <FolderOpen className="size-3.5" />
              Reveal in Finder
            </ContextMenuItem>
          )}
        </>
      ) : null}
      <ContextMenuItem onClick={() => (machineId ? openMachineFolder(machineId) : void addProjectFolder())}>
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
      {named ? (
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
