/** What the page works out of the worktrees the app found. Pure. */

/** The rules, by the names the app gives them. */
export type WorktreeRule = "merged" | "unchanged" | "inactive";

export type ReviewedWorktree = {
  projectId: string;
  projectName: string;
  /** The project's folder, which it is removed through. */
  root: string;
  path: string;
  /** "" for one on no branch. */
  branch: string;
  lastActive: number;
  sessions: number;
  state: string;
  /** The rules that would remove it now, were they on. */
  matches: readonly string[] | null;
  /** Why it isn't removed by itself, or what removing it loses. */
  keeps: readonly string[] | null;
};

export type WorktreeProject = { id: string; name: string; path: string; worktrees: ReviewedWorktree[] };

/** What the user knows one by: its branch, or else its folder. */
export function worktreeLabel(wt: Pick<ReviewedWorktree, "branch" | "path">): string {
  return wt.branch || wt.path.slice(wt.path.lastIndexOf("/") + 1);
}

/** By project, in the order they came, the longest unused first. */
export function byProject(rows: readonly ReviewedWorktree[]): WorktreeProject[] {
  const projects = new Map<string, WorktreeProject>();
  for (const wt of rows) {
    const project = projects.get(wt.projectId) ?? { id: wt.projectId, name: wt.projectName, path: wt.root, worktrees: [] };
    project.worktrees.push(wt);
    projects.set(wt.projectId, project);
  }
  for (const { worktrees } of projects.values()) worktrees.sort((a, b) => a.lastActive - b.lastActive);
  return [...projects.values()];
}

/** The paths a rule is about now. Each computer has rules of its own, so only this one's. */
export function matching(rows: readonly ReviewedWorktree[], rule: WorktreeRule, machineOf: (path: string) => string): string[] {
  return rows.filter((wt) => wt.matches?.includes(rule) && !machineOf(wt.path)).map((wt) => wt.path);
}

/** Merged, with nothing in the way: what "Select merged" picks. */
export function mergedAndFree(rows: readonly ReviewedWorktree[]): string[] {
  return rows.filter((wt) => wt.state === "merged" && !wt.keeps?.length).map((wt) => wt.path);
}

/** A worktree in a question about several: where it is, and what it holds. */
export function worktreeLine(wt: ReviewedWorktree): string {
  const name = `${wt.projectName}: ${worktreeLabel(wt)}`;
  return wt.keeps?.length ? `${name}\n${wt.keeps.join(", ")}` : name;
}

export function countWorktrees(n: number): string {
  return n === 1 ? "1 worktree" : `${n} worktrees`;
}
