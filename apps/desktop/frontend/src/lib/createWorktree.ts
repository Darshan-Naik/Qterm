import { invalidateGit } from "@/queries";
import type { ProjectInfo } from "@/store/ui";
import { GitCreateWorktree, WriteSession } from "../../wailsjs/go/main/App";
import { createPanelTerminalSession, showSessionBelow } from "./terminalPanel";

export type NewWorktreeResult = { ok: true; path: string; setupCommand: string } | { ok: false; error: string };

/** A worktree on a new branch, set up as the project says. It never takes a branch that is there already. */
export async function createBranchWorktree(
  project: ProjectInfo,
  branch: string,
  from: string
): Promise<NewWorktreeResult> {
  const made = await GitCreateWorktree(project.path, {
    path: "",
    newBranch: branch,
    commitish: from,
    detach: false,
    force: false,
    shared: project.worktreeShared ?? "",
    setupScript: project.worktreeSetup ?? "",
  });
  if (!made?.ok || !made.path) return { ok: false, error: made?.stderr ?? "" };
  invalidateGit(project.path);
  invalidateGit(made.path);
  return { ok: true, path: made.path, setupCommand: made.setupCommand ?? "" };
}

/** Runs a new worktree's setup script in the terminal panel, leaving the focus where it is. */
export async function runWorktreeSetup(projectId: string, path: string, command: string): Promise<void> {
  if (!command) return;
  const terminal = await createPanelTerminalSession(projectId, "Worktree setup", path);
  await showSessionBelow(terminal, { focus: false });
  await WriteSession(terminal.id, `${command}\n`);
}
