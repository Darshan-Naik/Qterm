import { useMemo } from "react";
import { asWorktrees, type GitWorktree } from "@/features/git/types";
import { pickedCheckout, splitCheckoutId } from "@/lib/checkout";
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
  /** It is a git repository. */
  isRepo: boolean;
};

/** Where the New tab's work will run: the place picked in it while that exists, else the sidebar's. */
export function useNewChatPlace(draft: NewChatDraft): NewChatPlace {
  const all = useUI((s) => s.projects);
  // Only sessions run on other machines for now.
  const projects = useMemo(() => (draft.kind === "session" ? all : all.filter((p) => !p.machine)), [all, draft.kind]);
  const picked = useUI(pickedCheckout);
  const known = (id: string) => projects.some((p) => p.id === id);
  const sidebar = splitCheckoutId(picked ?? "");
  const own = draft.projectId !== null && (draft.projectId === "" || known(draft.projectId));
  const projectId = own && draft.projectId !== null ? draft.projectId : known(sidebar.projectId) ? sidebar.projectId : "";
  const wanted = own ? draft.worktree : projectId ? sidebar.worktree : "";
  const project = projects.find((p) => p.id === projectId);

  const { data: listed } = useGitWorktrees(project?.path, !!project);
  const worktrees = useMemo(
    () => asWorktrees(listed).filter((w) => !w.main && !w.bare && !w.prunable),
    [listed]
  );
  // Taken at its word until the list is in.
  const worktree = !listed || worktrees.some((w) => w.path === wanted) ? wanted : "";
  const folder = worktree || project?.path || "";
  const { data: git } = useGitStatus(folder || undefined);
  return { projects, projectId, project, worktrees, worktree, folder, branch: git?.branch || "", isRepo: !!git?.isRepo };
}
