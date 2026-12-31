export type GitStatus = {
  path: string;
  isRepo: boolean;
  branch: string;
  dirty: boolean;
  ahead: number;
  behind: number;
  /** git status failed; the repo is not simply clean. */
  error?: string;
};

export type GitFile = {
  path: string;
  code: string;
  staged: boolean;
  unstaged: boolean;
  conflicted?: boolean;
  /** Renames: the path the file moved from. */
  oldPath?: string;
};

export type GitGraphRef = {
  name: string;
  kind: string;
};

export type GitGraphCommit = {
  hash: string;
  shortHash: string;
  author: string;
  email: string;
  ts: number;
  subject: string;
  parents: string[];
  refs: GitGraphRef[];
};

export type GitSnapshot = GitStatus & {
  upstream: string;
  /** There is somewhere to publish a branch without an upstream. */
  hasRemote: boolean;
  /** The checked-out commit. */
  head: string;
  inProgress: string;
  stashCount: number;
  files: GitFile[];
};

export type GitStash = {
  ref: string;
  message: string;
  age: string;
};

export type GitBranch = {
  name: string;
  current: boolean;
  date: number;
};

export type GitResult = {
  ok: boolean;
  stdout: string;
  stderr: string;
  cmd: string;
};

export type GitWorktree = {
  path: string;
  branch: string;
  bare: boolean;
  locked: boolean;
  main: boolean;
  /** Its folder is gone; Prune makes git forget it. */
  prunable: boolean;
};

export function asWorktrees(raw: unknown): GitWorktree[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => {
    const w = (item || {}) as Record<string, unknown>;
    return {
      path: String(w.path || w.Path || ""),
      branch: String(w.branch || w.Branch || ""),
      bare: !!(w.bare ?? w.Bare),
      locked: !!(w.locked ?? w.Locked),
      main: !!(w.main ?? w.Main),
      prunable: !!w.prunable,
    };
  });
}

export type GitWorktreeAdd = GitResult & {
  path: string;
};

export function asStatus(raw: unknown): GitStatus | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const s = raw as Partial<GitStatus>;
  return {
    path: s.path || "",
    isRepo: !!s.isRepo,
    branch: s.branch || "",
    dirty: !!s.dirty,
    ahead: Number(s.ahead) || 0,
    behind: Number(s.behind) || 0,
    error: s.error || undefined,
  };
}

export function asSnapshot(raw: unknown): GitSnapshot | undefined {
  const st = asStatus(raw);
  if (!st) return undefined;
  const s = raw as Partial<GitSnapshot>;
  const files = Array.isArray(s.files)
    ? s.files.map((f) => {
        const file = (f || {}) as Partial<GitFile>;
        return {
          path: file.path || "",
          code: file.code || "",
          staged: !!file.staged,
          unstaged: !!file.unstaged,
          conflicted: !!file.conflicted,
          oldPath: file.oldPath || undefined,
        };
      })
    : [];
  return {
    ...st,
    upstream: s.upstream || "",
    hasRemote: !!s.hasRemote,
    head: s.head || "",
    inProgress: s.inProgress || "",
    stashCount: Number(s.stashCount) || 0,
    files,
  };
}

export function trackingLabel(ahead: number, behind: number): string {
  const parts: string[] = [];
  if (ahead > 0) parts.push(`↑${ahead}`);
  if (behind > 0) parts.push(`↓${behind}`);
  return parts.join(" ");
}

export function chipTooltip(st: GitStatus): string {
  const bits = [`Git · ${st.branch || "detached"}`];
  if (st.ahead > 0) bits.push(`${st.ahead} unpushed`);
  if (st.behind > 0) bits.push(`${st.behind} unpulled`);
  if (st.dirty) bits.push("uncommitted changes");
  return bits.join(" · ");
}

/** The one letter that says what happened to a file, from git's two. */
export function statusLetter(code: string): string {
  const xy = (code || "  ").padEnd(2, " ");
  if (xy === "??") return "U";
  const mark = xy[0] !== " " ? xy[0] : xy[1];
  return (mark || "?").trim() || "?";
}

export type GitStatusLook = { letter: string; word: string; tone: string };

const STATUS_LOOK: Record<string, Omit<GitStatusLook, "letter">> = {
  "!": { word: "Conflicted", tone: "text-git-conflict" },
  M: { word: "Modified", tone: "text-git-modified" },
  T: { word: "Modified", tone: "text-git-modified" },
  A: { word: "Added", tone: "text-git-added" },
  D: { word: "Deleted", tone: "text-git-deleted" },
  R: { word: "Renamed", tone: "text-git-renamed" },
  C: { word: "Copied", tone: "text-git-renamed" },
  U: { word: "Untracked", tone: "text-git-untracked" },
};

/** One look for what happened to a file, in every list and diff. */
export function gitStatusLook(letter: string): GitStatusLook {
  return { letter, ...(STATUS_LOOK[letter] ?? { word: "Changed", tone: "text-muted-foreground" }) };
}

export function fileParts(path: string): { dir: string; name: string } {
  const i = path.lastIndexOf("/");
  if (i < 0) return { dir: "", name: path };
  return { dir: path.slice(0, i), name: path.slice(i + 1) };
}
