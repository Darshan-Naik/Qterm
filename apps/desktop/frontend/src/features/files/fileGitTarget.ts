import { DEFAULT_SCOPE } from "../../store/defaults.ts";

export type FileGitTarget = {
  projectId: string;
  repoPath: string;
  relPath: string;
};

export type ProjectRootLike = {
  id: string;
  path: string;
};

/**
 * Resolve git repo path and repo-relative file path for any open file tab,
 * whether it was opened from the file tree, git panel, worktree, or an
 * absolute path link in chat/terminal.
 */
export function resolveFileGitTarget(
  tab: { projectId: string | null; repoPath?: string; path: string },
  projects: readonly ProjectRootLike[],
): FileGitTarget | null {
  const proj =
    tab.projectId && tab.projectId !== DEFAULT_SCOPE && tab.projectId !== "_unbound"
      ? projects.find((p) => p.id === tab.projectId)
      : undefined;

  // Explicit relative path under a known repo/project root.
  if (!tab.path.startsWith("/")) {
    const repoPath = tab.repoPath || proj?.path || "";
    if (!repoPath) return null;
    return { projectId: proj?.id ?? tab.projectId ?? "", repoPath, relPath: tab.path };
  }

  // Absolute path: prefer matching the longest registered project root first.
  let bestOwner: { project: ProjectRootLike; rel: string } | null = null;
  for (const p of projects) {
    const base = p.path.replace(/\/+$/, "");
    if (!base) continue;
    if (tab.path.startsWith(base + "/")) {
      if (!bestOwner || base.length > bestOwner.project.path.replace(/\/+$/, "").length) {
        bestOwner = { project: p, rel: tab.path.slice(base.length + 1) };
      }
    }
  }
  if (bestOwner) {
    return {
      projectId: bestOwner.project.id,
      repoPath: bestOwner.project.path,
      relPath: bestOwner.rel,
    };
  }

  // Otherwise, if a repoPath was passed and prefixes the absolute path, strip it.
  if (tab.repoPath) {
    const base = tab.repoPath.replace(/\/+$/, "");
    if (tab.path.startsWith(base + "/")) {
      return {
        projectId: tab.projectId ?? "",
        repoPath: base,
        relPath: tab.path.slice(base.length + 1),
      };
    }
  }

  // Fallback for files inside an unregistered git repo (e.g. a worktree or Home dir):
  // git resolves the enclosing repository from the file's parent directory.
  const slash = tab.path.lastIndexOf("/");
  if (slash <= 0 || slash === tab.path.length - 1) return null;
  return {
    projectId: tab.projectId ?? "",
    repoPath: tab.path.slice(0, slash),
    relPath: tab.path.slice(slash + 1),
  };
}
