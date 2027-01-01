export type CrumbSegment = {
  kind: "bot" | "group" | "project" | "worktree" | "session";
  label: string;
};

export type ContextCrumbInput = {
  session?: { name?: string; cwd?: string } | null;
  /** The checkout in front when no session is. */
  folder?: string;
  project?: { name?: string; path?: string } | null;
  /** What the tab in front shows when it isn't a session: an orchestrator, a schedule, New. */
  tabTitle?: string;
  /** The project's sidebar group, when it has one. */
  group?: { name?: string } | null;
  /** The bot whose space the tab in front is in. */
  bot?: { name?: string } | null;
};

function clean(value: string | undefined): string {
  return (value || "").trim();
}

function normalizePath(path: string): string {
  return path.replace(/\/+$/, "");
}

/** Folder name when the session directory is not the project checkout. */
export function worktreeCrumbLabel(cwd: string | undefined, projectPath: string | undefined): string | null {
  const dir = normalizePath(clean(cwd));
  const root = normalizePath(clean(projectPath));
  if (!dir || !root || dir === root) return null;
  const slash = dir.lastIndexOf("/");
  const name = (slash >= 0 ? dir.slice(slash + 1) : dir).trim();
  return name || null;
}

/**
 * Active location: the project's group, project, worktree when the session
 * lives outside the checkout, then session. In a bot's space it starts at the
 * bot. Empty labels are omitted. No product name.
 */
export function contextBreadcrumb(input: ContextCrumbInput): CrumbSegment[] {
  const segments: CrumbSegment[] = [];
  const botName = clean(input.bot?.name);
  if (botName) segments.push({ kind: "bot", label: botName });
  const groupName = input.project ? clean(input.group?.name) : "";
  if (groupName) segments.push({ kind: "group", label: groupName });
  const projectName = clean(input.project?.name);
  if (projectName) segments.push({ kind: "project", label: projectName });

  if (input.project) {
    const worktree = worktreeCrumbLabel(input.session ? input.session.cwd : input.folder, input.project.path);
    if (worktree) segments.push({ kind: "worktree", label: worktree });
  }

  const sessionName = clean(input.session?.name) || clean(input.tabTitle);
  if (sessionName) segments.push({ kind: "session", label: sessionName });
  return segments;
}

export function formatContextBreadcrumb(segments: CrumbSegment[]): string {
  return segments.map((segment) => segment.label).join(" / ");
}
