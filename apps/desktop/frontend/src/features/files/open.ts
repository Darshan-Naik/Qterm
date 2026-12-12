import { uiStore } from "@/store/store";
import type { EditorOverlayState } from "@/store/types";
import { rememberToolsView } from "@/features/sidebar/toolsViewMemory";
import { ownerOf } from "@/features/terminal/filePathLinks";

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

export function openFileViewer(opts: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealToken?: number;
}) {
  const overlay: EditorOverlayState = {
    kind: "file",
    projectId: opts.projectId,
    repoPath: opts.repoPath,
    path: opts.path,
    revealLine: opts.revealLine,
    revealToken: opts.revealToken,
  };
  uiStore.set({ editorOverlay: overlay });
}

/** Open an absolute path in the viewer, in the project that owns it when there is one. */
export function openAbsoluteFile(abs: string, line?: number) {
  const owner = ownerOf(abs, uiStore.get().projects);
  openFileViewer({
    projectId: owner ? owner.project.id : null,
    path: owner ? owner.rel : abs,
    revealLine: line,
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
