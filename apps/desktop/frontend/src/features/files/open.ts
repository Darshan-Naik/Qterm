import { uiStore } from "@/store/store";
import type { EditorOverlayState, OpenFileTab } from "@/store/types";
import { rememberToolsView } from "@/features/sidebar/toolsViewMemory";
import { checkoutOfFile, splitCheckoutId } from "@/lib/checkout";
import { resolveFileGitTarget as resolveFileGitTargetCore, type FileGitTarget } from "./fileGitTarget";
import { confirmDiscardUnsaved } from "./unsaved";

export type { FileGitTarget };

export function fileTabId(target: {
  projectId: string | null;
  repoPath?: string;
  path: string;
}): string {
  return `${target.projectId ?? ""}\0${target.repoPath ?? ""}\0${target.path}`;
}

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

export function openFileViewer(opts: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealColumn?: number;
  revealToken?: number;
  preview?: boolean;
}) {
  // Normalize project-owned absolute paths (e.g. opened from chat links) so the
  // tab inherits project color, git blame, file history, and LSP automatically.
  const normalized = { ...opts, ...(opts.projectId || opts.repoPath ? null : placeOf(opts.path)) };
  // The project's own folder goes without saying: one tab, whoever opened it.
  const own = uiStore.get().projects.find((p) => p.id === normalized.projectId)?.path;
  if (own && normalized.repoPath?.replace(/\/+$/, "") === own.replace(/\/+$/, "")) normalized.repoPath = undefined;

  const id = fileTabId(normalized);
  const cur = uiStore.get();
  const tabs = cur.openFileTabs;
  const existingIdx = tabs.findIndex((t) => t.id === id);
  let nextTabs: OpenFileTab[];

  if (existingIdx >= 0) {
    nextTabs = tabs.map((t, i) =>
      i === existingIdx
        ? {
            ...t,
            preview: normalized.preview ? t.preview : false,
            revealLine: normalized.revealLine ?? t.revealLine,
            revealColumn: normalized.revealLine ? normalized.revealColumn : t.revealColumn,
            revealToken: normalized.revealToken ?? t.revealToken,
          }
        : t,
    );
  } else {
    const created: OpenFileTab = {
      id,
      projectId: normalized.projectId,
      repoPath: normalized.repoPath,
      path: normalized.path,
      preview: normalized.preview ?? false,
      revealLine: normalized.revealLine,
      revealColumn: normalized.revealColumn,
      revealToken: normalized.revealToken,
    };
    const previewIdx = normalized.preview
      ? tabs.findIndex((t) => t.preview && !t.dirty && !t.pinned)
      : -1;
    if (previewIdx >= 0) {
      nextTabs = tabs.map((t, i) => (i === previewIdx ? created : t));
    } else {
      nextTabs = [...tabs, created];
    }
  }

  const overlay: EditorOverlayState = {
    kind: "file",
    projectId: normalized.projectId,
    repoPath: normalized.repoPath,
    path: normalized.path,
    revealLine: normalized.revealLine,
    revealColumn: normalized.revealColumn,
    revealToken: normalized.revealToken,
  };
  uiStore.set({ openFileTabs: nextTabs, editorOverlay: overlay });
}

export function activateFileTab(id: string) {
  const tab = uiStore.get().openFileTabs.find((t) => t.id === id);
  if (!tab) return;
  uiStore.set({
    editorOverlay: {
      kind: "file",
      projectId: tab.projectId,
      repoPath: tab.repoPath,
      path: tab.path,
      revealLine: tab.revealLine,
      revealColumn: tab.revealColumn,
      revealToken: tab.revealToken,
    },
  });
}

export function orderedFileTabs(tabs: OpenFileTab[]): OpenFileTab[] {
  const pinned: OpenFileTab[] = [];
  const unpinned: OpenFileTab[] = [];
  for (const tab of tabs) {
    if (tab.pinned) pinned.push(tab);
    else unpinned.push(tab);
  }
  return [...pinned, ...unpinned];
}

export function promoteFileTab(id: string) {
  const tabs = uiStore.get().openFileTabs;
  const idx = tabs.findIndex((t) => t.id === id);
  if (idx < 0 || !tabs[idx].preview) return;
  uiStore.set({
    openFileTabs: tabs.map((t, i) => (i === idx ? { ...t, preview: false } : t)),
  });
}

export function toggleFileTabPin(id: string) {
  const tabs = uiStore.get().openFileTabs;
  const idx = tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const nextPinned = !tabs[idx].pinned;
  uiStore.set({
    openFileTabs: tabs.map((t, i) =>
      i === idx
        ? { ...t, pinned: nextPinned, preview: nextPinned ? false : t.preview }
        : t,
    ),
  });
}

/** Close every unpinned file tab visually to the right of `id`. */
export async function closeFileTabsToRight(id: string): Promise<void> {
  const ordered = orderedFileTabs(uiStore.get().openFileTabs);
  const idx = ordered.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const toClose = ordered
    .slice(idx + 1)
    .filter((t) => !t.pinned)
    .map((t) => t.id);
  for (const tabId of toClose) {
    const ok = await closeFileTab(tabId);
    if (!ok) break;
  }
}

export function setFileTabDirty(id: string, dirty: boolean) {
  const tabs = uiStore.get().openFileTabs;
  const idx = tabs.findIndex((t) => t.id === id);
  if (idx < 0) return;
  const cur = tabs[idx];
  const nextPreview = dirty ? false : cur.preview;
  if (Boolean(cur.dirty) === dirty && cur.preview === nextPreview) return;
  uiStore.set({
    openFileTabs: tabs.map((t, i) =>
      i === idx ? { ...t, dirty, preview: nextPreview } : t,
    ),
  });
}

/** Close one open file tab, prompting if it has unsaved edits. */
export async function closeFileTab(id: string): Promise<boolean> {
  const cur = uiStore.get();
  const idx = cur.openFileTabs.findIndex((t) => t.id === id);
  if (idx < 0) {
    if (cur.editorOverlay?.kind === "file" && fileTabId(cur.editorOverlay) === id) {
      uiStore.set({ editorOverlay: null });
    }
    return true;
  }
  const tab = cur.openFileTabs[idx];
  const absPath = resolveFileTabAbsPath(tab);
  const ok = await confirmDiscardUnsaved(absPath, tab.dirty);
  if (!ok) return false;

  const latest = uiStore.get();
  const removeIdx = latest.openFileTabs.findIndex((t) => t.id === id);
  if (removeIdx < 0) return true;
  const nextTabs = latest.openFileTabs.filter((t) => t.id !== id);
  const wasActive =
    latest.editorOverlay?.kind === "file" && fileTabId(latest.editorOverlay) === id;

  if (!wasActive) {
    uiStore.set({ openFileTabs: nextTabs });
    return true;
  }
  const fallback = nextTabs[Math.min(removeIdx, nextTabs.length - 1)] ?? null;
  uiStore.set({
    openFileTabs: nextTabs,
    editorOverlay: fallback
      ? {
          kind: "file",
          projectId: fallback.projectId,
          repoPath: fallback.repoPath,
          path: fallback.path,
          revealLine: fallback.revealLine,
          revealColumn: fallback.revealColumn,
          revealToken: fallback.revealToken,
        }
      : null,
  });
  return true;
}

/** Where an absolute path is, as a tab names it: in a project or one of its worktrees, when it is in one. */
function placeOf(abs: string): { projectId: string | null; repoPath?: string; path: string } {
  const owner = abs.startsWith("/") ? checkoutOfFile(abs, uiStore.get()) : null;
  if (!owner) return { projectId: null, path: abs };
  const { projectId, worktree } = splitCheckoutId(owner.checkout);
  return { projectId, repoPath: worktree || undefined, path: owner.path };
}

/** Open an absolute path in the viewer, in the project that owns it when there is one. */
export function openAbsoluteFile(abs: string, line?: number, column?: number) {
  openFileViewer({
    ...placeOf(abs),
    revealLine: line,
    revealColumn: column,
    revealToken: Date.now(),
  });
}

export function openDiffViewer(opts: {
  projectId: string;
  repoPath?: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
}) {
  const overlay: EditorOverlayState = {
    kind: "diff",
    projectId: opts.projectId,
    repoPath: opts.repoPath,
    path: opts.path,
    staged: opts.staged,
    commit: opts.commit,
    oldPath: opts.oldPath,
    base: opts.base,
  };
  // Keep gitPanel intact so the right Git sidebar remains visible beside the diff.
  uiStore.set({ editorOverlay: overlay });
}

export function openChangesReview(projectId: string, repoPath?: string) {
  // Keep gitPanel intact so the right Git sidebar remains visible beside review.
  uiStore.set({
    editorOverlay: { kind: "review", projectId, repoPath },
  });
}

export function closeEditorOverlay() {
  uiStore.set({ editorOverlay: null });
}
