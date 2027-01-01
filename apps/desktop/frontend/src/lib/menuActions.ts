import { toast } from "sonner";
import {
  createAgentChat,
  createDefaultAgentChat,
} from "@/lib/sessions";
import { selectActiveProjectId } from "@/lib/activeProject";
import { archiveSession } from "@/lib/sessionArchive";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { settleFolders } from "@/lib/askUnsaved";
import { closeProjectPanes, closeSessionPanes, requestDeleteSession } from "@/lib/panes";
import { confirm } from "@/lib/confirm";
import { prompt } from "@/lib/prompt";
import { requestSessionRename } from "@/features/panes/PaneTitle";
import { inMacApp } from "@/engine/link";
import { openComputerFolder } from "@/features/machines/machineDialogs";
import { addProjects } from "@/lib/addProjects";
import { errorMessage } from "@/lib/errorMessage";
import { uiStore, type ProjectInfo } from "@/store/ui";
import {
  OpenInFinder,
  PickFolder,
  RemoveProject,
  RenameProject,
} from "../../wailsjs/go/main/App";

/** The session in front; none while another kind of tab is. */
function focusedSessionId() {
  const { focusedSessionId: id, sessions } = uiStore.get();
  return sessions.some((s) => s.id === id) ? id : null;
}

function activeProject() {
  const id = selectActiveProjectId(uiStore.get());
  return id ? uiStore.get().projects.find((p) => p.id === id) || null : null;
}

/** Terminal — rename focused (pane title / sidebar row). */
export function renameFocusedTerminal() {
  const id = focusedSessionId();
  if (!id) {
    toast.message("No terminal focused");
    return;
  }
  requestSessionRename(id);
}

/** Terminal — close panes showing focused session (PTY kept). */
export async function closeFocusedTerminalPanes() {
  const id = focusedSessionId();
  if (!id) return;
  await closeSessionPanes(id);
}

/** Terminal — delete focused session (opens confirmation). */
export async function archiveFocusedSession() {
  const id = focusedSessionId();
  const session = uiStore.get().sessions.find((s) => s.id === id);
  if (!session || isPanelTerminal(session)) return;
  await archiveSession(session.id);
}

export async function deleteFocusedTerminal() {
  const id = focusedSessionId();
  if (!id) return;
  await requestDeleteSession(id);
}

/** Project — agent chat in the active project (or home). Primary New action. */
export async function newSessionInActiveProject() {
  const project = activeProject();
  if (project) await createAgentChat(project.id);
  else await createDefaultAgentChat();
}

/** Project — rename active project. */
export async function renameActiveProject() {
  const project = activeProject();
  if (!project) {
    toast.message("No project selected");
    return;
  }
  await renameProjectById(project.id, project.name);
}

/** Project — reveal folder in Finder. */
export async function revealActiveProject() {
  const project = activeProject();
  if (!project) {
    toast.message("No project selected");
    return;
  }
  await OpenInFinder(project.path);
}

/** Project — remove active project from sidebar. */
export async function removeActiveProject() {
  const project = activeProject();
  if (!project) {
    toast.message("No project selected");
    return;
  }
  await removeProjectById(project.id);
}

/** Project — pick a folder to add, and go to it. Null when none was. */
export async function addProjectFolder(): Promise<ProjectInfo | null> {
  if (!inMacApp()) {
    // A browser can't see the disk: the page lists its folders itself, and adds.
    openComputerFolder();
    return null;
  }
  try {
    const path = await PickFolder();
    return path ? ((await addProjects([path]))?.last ?? null) : null;
  } catch (e) {
    toast.error(errorMessage(e, "Could not add project"));
    return null;
  }
}

/** Project — rename by id (menu on a specific row). */
export async function renameProjectById(id: string, currentName: string) {
  const next = await prompt({ title: "Rename project", defaultValue: currentName, confirmLabel: "Rename" });
  if (!next?.trim() || next.trim() === currentName) return;
  await RenameProject(id, next.trim());
  uiStore.set({
    projects: uiStore.get().projects.map((p) => (p.id === id ? { ...p, name: next.trim() } : p)),
  });
}

/** Project — remove by id (menu on a specific row). */
export async function removeProjectById(id: string) {
  const state = uiStore.get();
  const project = state.projects.find((p) => p.id === id);
  const name = project?.name || "this project";
  const sessionCount = state.sessions.filter((s) => s.projectId === id).length;
  const ok = await confirm({
    title: "Remove project?",
    description:
      sessionCount > 0
        ? `Remove “${name}” from the sidebar? Its ${sessionCount} session${sessionCount === 1 ? "" : "s"} will also be removed. The folder on disk is kept.`
        : `Remove “${name}” from the sidebar? The folder on disk is kept.`,
    confirmLabel: "Remove",
    destructive: true,
  });
  if (!ok) return;
  const worktrees = state.sessions.flatMap((s) => (s.projectId === id && s.worktree ? [s.worktree] : []));
  if (!(await settleFolders([project?.path ?? "", ...worktrees]))) return;
  if (!(await closeProjectPanes(id))) return;

  // The window lets go of it when the app says it is gone (forgetProject).
  await RemoveProject(id);
}
