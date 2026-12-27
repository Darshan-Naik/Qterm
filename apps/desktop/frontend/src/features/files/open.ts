import { uiStore } from "@/store/store";
import { collectSessionIds } from "@/store/splits";
import type { TabReveal, TabState } from "@/store/types";
import { rememberToolsView } from "@/features/sidebar/toolsViewMemory";
import { checkoutOfFile, splitCheckoutId } from "@/lib/checkout";
import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { panelTabId, parseFileTab, type DiffTab, type FileTab } from "@/lib/panelTabs";
import { resolveFileGitTarget as resolveFileGitTargetCore, type FileGitTarget } from "./fileGitTarget";

export type { FileGitTarget };

export function resolveFileTabAbsPath(tab: {
  projectId: string | null;
  repoPath?: string;
  path: string;
}): string {
  const storeProjectPath = tab.projectId
    ? uiStore.get().projects.find((p) => p.id === tab.projectId)?.path ?? null
    : null;
  const useAbs = !tab.projectId || (!!tab.repoPath && tab.repoPath !== storeProjectPath);
  const targetPath =
    useAbs && tab.repoPath && !tab.path.startsWith("/")
      ? `${tab.repoPath.replace(/\/+$/, "")}/${tab.path.replace(/^\/+/, "")}`
      : tab.path;
  if (useAbs || tab.path.startsWith("/")) return targetPath;
  const projectPath = tab.repoPath || storeProjectPath || "";
  return `${projectPath.replace(/\/+$/, "")}/${tab.path}`;
}

export function openFilesPanel(projectId: string) {
  rememberToolsView("files");
  uiStore.set({
    filesPanel: { projectId },
    gitPanel: null,
    sidebarView: "files",
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    terminalFindOpen: false,
  });
}

export function closeFilesPanel() {
  const s = uiStore.get();
  uiStore.set({
    filesPanel: null,
    sidebarView: s.sidebarView === "files" ? "sessions" : s.sidebarView,
  });
}

export function resolveFileGitTarget(
  tab: { projectId: string | null; repoPath?: string; path: string },
  projects = uiStore.get().projects,
): FileGitTarget | null {
  return resolveFileGitTargetCore(tab, projects);
}

export type OpenFileOptions = {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealColumn?: number;
  revealToken?: number;
  preview?: boolean;
};

/** Where an absolute path is, as a tab names it: in a project or one of its worktrees, when it is in one. */
function placeOf(abs: string): Pick<FileTab, "projectId" | "repoPath" | "path"> {
  const owner = abs.startsWith("/") ? checkoutOfFile(abs, uiStore.get()) : null;
  if (!owner) return { projectId: null, path: abs };
  const { projectId, worktree } = splitCheckoutId(owner.checkout);
  return { projectId, repoPath: worktree || undefined, path: owner.path };
}

/**
 * One tab per file, however it was named: a file reached by its absolute path
 * (a link in a chat) is its checkout's, with its colour, blame, history and
 * language server. The same path in a worktree is another file.
 */
function fileTabFor(target: Pick<OpenFileOptions, "projectId" | "repoPath" | "path">): FileTab {
  const place = target.projectId || target.repoPath ? target : placeOf(target.path);
  return { kind: "file", projectId: place.projectId || null, repoPath: elsewhere(place), path: place.path };
}

/** A checkout, unless it is the project's own folder, which goes without saying. */
function elsewhere({ projectId, repoPath }: { projectId: string | null; repoPath?: string }): string | undefined {
  const folder = repoPath?.replace(/\/+$/, "");
  const own = uiStore.get().projects.find((p) => p.id === projectId)?.path.replace(/\/+$/, "");
  return folder && folder !== own ? folder : undefined;
}

/** The open tab showing this file under any name: two editors on one file would share its text. */
function openTabOf(tab: FileTab): string | undefined {
  const abs = resolveFileTabAbsPath(tab);
  return collectSessionIds(uiStore.get().splitTree).find((id) => {
    const open = parseFileTab(id);
    return !!open && resolveFileTabAbsPath(open) === abs;
  });
}

/** Opens a file as a tab. With `preview`, it takes the place of the last file only looked at. */
export function openFileViewer(opts: OpenFileOptions) {
  const tab = fileTabFor(opts);
  const reveal: TabReveal | undefined = opts.revealLine
    ? { line: opts.revealLine, column: opts.revealColumn, token: opts.revealToken }
    : undefined;
  openWorkspaceTab(openTabOf(tab) ?? panelTabId(tab), tab.projectId, { preview: opts.preview, reveal });
}

function patchTab(tabId: string, patch: TabState) {
  const { tabStates } = uiStore.get();
  uiStore.set({ tabStates: { ...tabStates, [tabId]: { ...tabStates[tabId], ...patch } } });
}

/** Keeps a tab that was only being looked at. */
export function promotePanelTab(tabId: string) {
  if (uiStore.get().tabStates[tabId]?.preview) patchTab(tabId, { preview: false });
}

export function togglePanelTabPin(tabId: string) {
  const pinned = !uiStore.get().tabStates[tabId]?.pinned;
  patchTab(tabId, pinned ? { pinned, preview: false } : { pinned });
}

/** An edited file's tab is there to stay. */
export function setFileTabDirty(tabId: string, dirty: boolean) {
  const cur = uiStore.get().tabStates[tabId];
  if (!!cur?.dirty === dirty && !(dirty && cur?.preview)) return;
  patchTab(tabId, dirty ? { dirty, preview: false } : { dirty });
}

/** Open an absolute path in the viewer, in the project that owns it when there is one. */
export function openAbsoluteFile(abs: string, line?: number, column?: number) {
  openFileViewer({ projectId: null, path: abs, revealLine: line, revealColumn: column, revealToken: Date.now() });
}

/**
 * Opens a diff as a tab. Going through a list of changes shows each in the
 * same tab, until one is kept (a double-click on it).
 */
export function openDiffViewer(diff: Omit<DiffTab, "kind">) {
  const tab: DiffTab = { kind: "diff", ...diff, repoPath: elsewhere(diff) };
  openWorkspaceTab(panelTabId(tab), diff.projectId || null, { preview: true });
}

/** Opens the review of a checkout's changes: one tab each. */
export function openChangesReview(projectId: string, repoPath?: string) {
  const id = panelTabId({ kind: "review", projectId, repoPath: elsewhere({ projectId, repoPath }) });
  openWorkspaceTab(id, projectId || null);
}
