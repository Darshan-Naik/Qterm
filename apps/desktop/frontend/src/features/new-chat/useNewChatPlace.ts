import { useMemo } from "react";
import { asWorktrees, type GitWorktree } from "@/features/git/types";
import { isUnbound } from "@/lib/sessions";
import { useGitStatus, useGitWorktrees } from "@/queries";
import { useUI, type ProjectInfo } from "@/store/ui";
import type { NewChatDraft } from "./newChatDraft";

export type NewChatPlace = {
  projects: ProjectInfo[];
  /** "" is Home. */
  projectId: string;
  project: ProjectInfo | undefined;
  /** Checkouts of the project besides its own folder. */
  worktrees: GitWorktree[];
  /** The one picked, "" for the project's own folder. */
  worktree: string;
  /** Where the agent will run; "" at Home. */
  folder: string;
  branch: string;
};

/** Where the New tab's work will run: the picked project while it exists, else the sidebar's. */
export function useNewChatPlace(draft: NewChatDraft): NewChatPlace {
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);
  const known = (id: string) => projects.some((p) => p.id === id);
  const followed = !isUnbound(activeScope) && known(activeScope) ? activeScope : "";
  const projectId = draft.projectId !== null && (draft.projectId === "" || known(draft.projectId)) ? draft.projectId : followed;
  const project = projects.find((p) => p.id === projectId);

  const { data: listed } = useGitWorktrees(project?.path, !!project);
  const worktrees = useMemo(
    () => asWorktrees(listed).filter((w) => !w.main && !w.bare && !w.prunable),
    [listed]
  );
  const worktree = worktrees.some((w) => w.path === draft.worktree) ? draft.worktree : "";
  const folder = worktree || project?.path || "";
  const { data: git } = useGitStatus(folder || undefined);
  return { projects, projectId, project, worktrees, worktree, folder, branch: git?.branch || "" };
}
