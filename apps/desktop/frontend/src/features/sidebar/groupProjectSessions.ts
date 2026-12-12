import type { SessionInfo } from "../../store/types.ts";

export type SessionNode = {
  session: SessionInfo;
  children: SessionNode[];
};

export type WorktreeBucket = {
  /** Normalized absolute cwd for this worktree. */
  cwd: string;
  /** Short label for the rail (folder basename). */
  label: string;
  roots: SessionNode[];
};

export type ProjectSessionTree = {
  /** Top-level sessions on the project checkout (not a linked worktree). */
  roots: SessionNode[];
  /** Worktree groups, each with its own top-level sessions. */
  worktrees: WorktreeBucket[];
};

function normalizePath(path: string): string {
  return (path || "").replace(/\/+$/, "");
}

function isWorktreeCwd(cwd: string, projectPath: string): boolean {
  const a = normalizePath(cwd);
  const b = normalizePath(projectPath);
  return !!a && !!b && a !== b;
}

function basename(path: string): string {
  const n = normalizePath(path);
  const i = n.lastIndexOf("/");
  return i >= 0 ? n.slice(i + 1) : n || "worktree";
}

function sortSessions(a: SessionInfo, b: SessionInfo): number {
  const ac = a.createdAt || "";
  const bc = b.createdAt || "";
  if (ac !== bc) return ac < bc ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function sortNodes(nodes: SessionNode[]): void {
  nodes.sort((a, b) => sortSessions(a.session, b.session));
  for (const n of nodes) sortNodes(n.children);
}

export type LinkedWorktreeInfo = {
  path: string;
  branch?: string;
};

/** Nest sessions by parentSessionId, then split top-level roots into main vs worktrees. */
export function groupProjectSessions(
  sessions: SessionInfo[],
  projectPath: string,
  extraWorktrees?: readonly LinkedWorktreeInfo[]
): ProjectSessionTree {
  const byId = new Map<string, SessionNode>();
  for (const session of sessions) {
    byId.set(session.id, { session, children: [] });
  }

  const top: SessionNode[] = [];
  for (const node of byId.values()) {
    const parentId = node.session.parentSessionId;
    const parent = parentId ? byId.get(parentId) : undefined;
    if (parent) parent.children.push(node);
    else top.push(node);
  }

  const roots: SessionNode[] = [];
  const buckets = new Map<string, SessionNode[]>();
  const branchHints = new Map<string, string>();
  if (extraWorktrees) {
    for (const wt of extraWorktrees) {
      const cwd = normalizePath(wt.path);
      if (!isWorktreeCwd(cwd, projectPath)) continue;
      if (!buckets.has(cwd)) buckets.set(cwd, []);
      if (wt.branch) branchHints.set(cwd, wt.branch);
    }
  }
  for (const node of top) {
    const cwd = normalizePath(node.session.cwd);
    if (isWorktreeCwd(cwd, projectPath)) {
      const list = buckets.get(cwd) || [];
      list.push(node);
      buckets.set(cwd, list);
    } else {
      roots.push(node);
    }
  }

  sortNodes(roots);
  const worktrees: WorktreeBucket[] = [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([cwd, list]) => {
      sortNodes(list);
      return { cwd, label: branchHints.get(cwd) || basename(cwd), roots: list };
    });

  return { roots, worktrees };
}

/** Every session id in a forest, descendants included. */
export function collectNodeIds(nodes: readonly SessionNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    out.push(node.session.id);
    collectNodeIds(node.children, out);
  }
  return out;
}
