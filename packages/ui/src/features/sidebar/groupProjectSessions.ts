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
  /** A worktree of the project, not just another folder a session works in. */
  linked: boolean;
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

/**
 * Sidebar order within a project: pinned first, then where the user dragged
 * them, then oldest first. Sessions never placed follow the placed ones.
 */
export function compareSessions(
  a: Pick<SessionInfo, "id" | "createdAt" | "pinned" | "sortOrder">,
  b: Pick<SessionInfo, "id" | "createdAt" | "pinned" | "sortOrder">
): number {
  const pa = a.pinned ? 0 : 1;
  const pb = b.pinned ? 0 : 1;
  if (pa !== pb) return pa - pb;
  const oa = a.sortOrder || Number.POSITIVE_INFINITY;
  const ob = b.sortOrder || Number.POSITIVE_INFINITY;
  if (oa !== ob) return oa < ob ? -1 : 1;
  const ac = a.createdAt || "";
  const bc = b.createdAt || "";
  if (ac !== bc) return ac < bc ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * A project's session ids in their new order after `draggedId` is dropped
 * before or after `targetId`. `ordered` is the project's sessions as listed.
 */
export function moveSessionId(
  ordered: readonly string[],
  draggedId: string,
  targetId: string,
  place: "before" | "after"
): string[] {
  if (draggedId === targetId || !ordered.includes(draggedId) || !ordered.includes(targetId)) {
    return [...ordered];
  }
  const rest = ordered.filter((id) => id !== draggedId);
  const at = rest.indexOf(targetId) + (place === "after" ? 1 : 0);
  rest.splice(at, 0, draggedId);
  return rest;
}

function sortSessions(a: SessionInfo, b: SessionInfo): number {
  return compareSessions(a, b);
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
  const linked = new Set<string>();
  if (extraWorktrees) {
    for (const wt of extraWorktrees) {
      const cwd = normalizePath(wt.path);
      if (!isWorktreeCwd(cwd, projectPath)) continue;
      if (!buckets.has(cwd)) buckets.set(cwd, []);
      linked.add(cwd);
      if (wt.branch) branchHints.set(cwd, wt.branch);
    }
  }
  for (const node of top) {
    const cwd = normalizePath(node.session.worktree || node.session.cwd);
    if (isWorktreeCwd(cwd, projectPath)) {
      const list = buckets.get(cwd) || [];
      list.push(node);
      buckets.set(cwd, list);
      if (node.session.worktree) linked.add(cwd);
    } else {
      roots.push(node);
    }
  }

  sortNodes(roots);
  const worktrees: WorktreeBucket[] = [...buckets.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([cwd, list]) => {
      sortNodes(list);
      return { cwd, label: branchHints.get(cwd) || basename(cwd), linked: linked.has(cwd), roots: list };
    });

  return { roots, worktrees };
}

/** Every session under one, however deep. */
export function sessionsUnder(
  sessions: readonly Pick<SessionInfo, "id" | "parentSessionId">[],
  id: string | null
): ReadonlySet<string> {
  const under = new Set<string>();
  if (!id) return under;
  for (let grew = true; grew; ) {
    grew = false;
    for (const s of sessions) {
      const parent = s.parentSessionId;
      if (s.id === id || under.has(s.id) || !parent || (parent !== id && !under.has(parent))) continue;
      under.add(s.id);
      grew = true;
    }
  }
  return under;
}

/** Every session id in a forest, descendants included. */
export function collectNodeIds(nodes: readonly SessionNode[], out: string[] = []): string[] {
  for (const node of nodes) {
    out.push(node.session.id);
    collectNodeIds(node.children, out);
  }
  return out;
}
