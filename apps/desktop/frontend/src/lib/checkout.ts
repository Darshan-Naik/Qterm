import { ownerOf } from "../features/terminal/filePathLinks.ts";
import type { ProjectInfo, SessionInfo, UIState } from "../store/types.ts";
import { isUnboundScope } from "./terminalDrawerState.ts";

// A checkout is one of the folders a project's files are in: its own, or one
// of its worktrees. Its id is the project's for its own folder and
// "<project>:<folder>" for a worktree (app_checkouts.go reads them), so what is
// kept per project (lists, open folders, language servers) is kept per checkout,
// and a selector can hand one out without a new object each time.

type Projects = readonly Pick<ProjectInfo, "id" | "path">[];
type Places = Pick<UIState, "sessions" | "projects" | "activeScope" | "focusedSessionId" | "activeCheckout">;

/** Where linked worktrees made by the app live, in the main checkout. */
const WORKTREE_DIR = ".worktree/";

const trimSlash = (path: string | undefined) => (path ?? "").replace(/\/+$/, "");

export function checkoutId(projectId: string, worktree?: string): string {
  const folder = trimSlash(worktree);
  return folder ? `${projectId}:${folder}` : projectId;
}

/** `worktree` is "" for the project's own folder. */
export function splitCheckoutId(id: string): { projectId: string; worktree: string } {
  const at = id.indexOf(":");
  return at < 0 ? { projectId: id, worktree: "" } : { projectId: id.slice(0, at), worktree: id.slice(at + 1) };
}

/** The checkout's folder, "" when its project is gone. */
export function checkoutFolder(id: string, projects: Projects): string {
  const { projectId, worktree } = splitCheckoutId(id);
  const project = projects.find((p) => p.id === projectId);
  return project ? worktree || trimSlash(project.path) : "";
}

export function sessionCheckout(session: Pick<SessionInfo, "projectId" | "worktree">): string | null {
  return isUnboundScope(session.projectId) ? null : checkoutId(session.projectId, session.worktree);
}

/** The checkout picked in the sidebar: the active project's own, unless a worktree of it was. */
export function pickedCheckout(s: Omit<Places, "sessions" | "focusedSessionId">): string | null {
  if (isUnboundScope(s.activeScope) || !s.projects.some((p) => p.id === s.activeScope)) return null;
  const picked = s.activeCheckout;
  return picked && splitCheckoutId(picked).projectId === s.activeScope ? picked : s.activeScope;
}

/**
 * The checkout in front, which everything that works on files follows: the one
 * the focused session works in, else the one picked in the sidebar. Null at Home.
 */
export function checkoutInFront(s: Places): string | null {
  const session = s.sessions.find((x) => x.id === s.focusedSessionId);
  if (!session) return pickedCheckout(s);
  return s.projects.some((p) => p.id === session.projectId) ? sessionCheckout(session) : null;
}

/** The checkout in front, or picked, when it is one of this project's, else the project's own. */
export function projectCheckout(s: Places, projectId: string): string {
  const isOurs = (id: string | null) => !!id && splitCheckoutId(id).projectId === projectId;
  return [checkoutInFront(s), pickedCheckout(s)].find(isOurs) ?? projectId;
}

/** Where a new shell in a project starts: the checkout in front, when it is one of the project's. */
export function shellFolder(s: Places, projectId: string): string {
  return checkoutFolder(projectCheckout(s, projectId), s.projects);
}

/**
 * The folder git works in for a project: the worktree in front, or the folder
 * of a session that is in some other repository kept inside the project.
 */
export function gitFolder(s: Places, projectId: string, sessionId: string | null): string {
  const own = trimSlash(s.projects.find((p) => p.id === projectId)?.path);
  if (!own) return "";
  const session = s.sessions.find((x) => x.id === sessionId);
  if (session?.projectId === projectId) return session.worktree || trimSlash(session.cwd) || own;
  const picked = session ? null : pickedCheckout(s);
  return picked && splitCheckoutId(picked).projectId === projectId ? checkoutFolder(picked, s.projects) : own;
}

/** The checkout an absolute path is in, and the path from its root. */
export function checkoutOfFile(abs: string, s: Places): { checkout: string; path: string } | null {
  const roots = s.projects.map((p) => ({ path: p.path, checkout: p.id }));
  const add = (checkout: string | null | undefined) => {
    const worktree = checkout ? splitCheckoutId(checkout).worktree : "";
    if (checkout && worktree) roots.push({ path: worktree, checkout });
  };
  for (const session of s.sessions) add(sessionCheckout(session));
  add(s.activeCheckout);
  const owner = ownerOf(abs, roots);
  if (!owner) return null;
  // One the app made that no session is in.
  const name = owner.rel.startsWith(WORKTREE_DIR) ? owner.rel.slice(WORKTREE_DIR.length).split("/")[0] : "";
  const inside = WORKTREE_DIR.length + name.length + 1;
  if (name && owner.rel.length > inside) {
    const worktree = `${trimSlash(owner.project.path)}/${WORKTREE_DIR}${name}`;
    const { projectId } = splitCheckoutId(owner.project.checkout);
    return { checkout: checkoutId(projectId, worktree), path: owner.rel.slice(inside) };
  }
  return { checkout: owner.project.checkout, path: owner.rel };
}
