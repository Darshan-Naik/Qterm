import { projectAccent } from "../../lib/projectColors.ts";

type ProjectLike = { id: string; name: string; path: string; color?: string };

const WORKTREE_DIR = "/.worktree/";

function trimSlash(p: string): string {
  return (p || "").replace(/\/+$/, "");
}

/** Exact path or longest project prefix that contains cwd. */
export function findProjectForCwd<T extends ProjectLike>(
  cwd: string | undefined,
  projects: readonly T[]
): T | null {
  if (!cwd?.trim()) return null;
  const norm = trimSlash(cwd);
  let best: T | null = null;
  for (const p of projects) {
    const base = trimSlash(p.path);
    if (!base) continue;
    if (norm === base || norm.startsWith(base + "/")) {
      if (!best || base.length > trimSlash(best.path).length) best = p;
    }
  }
  return best;
}

/**
 * Where a past conversation was held, as the sidebar names it: the project,
 * or "project · branch" for one of its worktrees, in the project's colour.
 */
export function historyProjectLabel(
  cwd: string | undefined,
  projects: readonly ProjectLike[]
): { name: string; color: string } | null {
  const project = findProjectForCwd(cwd, projects);
  if (!project || !cwd) return null;
  const rest = trimSlash(cwd).slice(trimSlash(project.path).length);
  const color = projectAccent(project.color);
  if (rest.startsWith(WORKTREE_DIR)) {
    const branch = rest.slice(WORKTREE_DIR.length).split("/")[0];
    if (branch) return { name: `${project.name} · ${branch}`, color };
  }
  return { name: project.name, color };
}
