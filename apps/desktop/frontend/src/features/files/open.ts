import { uiStore } from "@/store/store";
import type { EditorOverlayState } from "@/store/types";

export function openFilesPanel(projectId: string) {
  uiStore.set({ filesPanel: { projectId }, browserPanel: null, gitPanel: null });
}

export function closeFilesPanel() {
  uiStore.set({ filesPanel: null });
}

export function openFileViewer(opts: {
  projectId: string | null;
  path: string;
  revealLine?: number;
  revealToken?: number;
}) {
  const overlay: EditorOverlayState = {
    kind: "file",
    projectId: opts.projectId,
    path: opts.path,
    revealLine: opts.revealLine,
    revealToken: opts.revealToken,
  };
  uiStore.set({ editorOverlay: overlay });
}

export function openDiffViewer(opts: {
  projectId: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
}) {
  const overlay: EditorOverlayState = {
    kind: "diff",
    projectId: opts.projectId,
    path: opts.path,
    staged: opts.staged,
    commit: opts.commit,
    oldPath: opts.oldPath,
    base: opts.base,
  };
  uiStore.set({ editorOverlay: overlay, gitPanel: null });
}

export function openChangesReview(projectId: string) {
  uiStore.set({
    editorOverlay: { kind: "review", projectId },
    gitPanel: null,
  });
}

export function closeEditorOverlay() {
  uiStore.set({ editorOverlay: null });
}
