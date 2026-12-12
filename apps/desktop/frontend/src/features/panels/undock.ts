import {
  ClosePanelWindow,
  IsPanelWindowOpen,
  OpenPanelWindow,
} from "../../../wailsjs/go/main/App";
import { closeBrowserPanel } from "@/features/browser/open";
import { closeEditorOverlay } from "@/features/files/open";
import { uiStore } from "@/store/store";
import type { EditorOverlayState } from "@/store/types";

export type UndockKind = "review" | "diff" | "browser" | "session";

function paramsFromOverlay(overlay: EditorOverlayState): Record<string, string> {
  if (overlay.kind === "review") {
    const params: Record<string, string> = { projectId: overlay.projectId };
    if (overlay.repoPath) params.repoPath = overlay.repoPath;
    return params;
  }
  if (overlay.kind === "diff") {
    const params: Record<string, string> = {
      projectId: overlay.projectId,
      path: overlay.path,
      staged: overlay.staged ? "1" : "0",
    };
    if (overlay.repoPath) params.repoPath = overlay.repoPath;
    if (overlay.commit) params.commit = overlay.commit;
    if (overlay.oldPath) params.oldPath = overlay.oldPath;
    if (overlay.base) params.base = overlay.base;
    return params;
  }
  return {};
}

/** Undock the current editor overlay (review or diff) into a named window. */
export async function undockEditorOverlay() {
  const overlay = uiStore.get().editorOverlay;
  if (!overlay || (overlay.kind !== "review" && overlay.kind !== "diff")) return;
  const kind = overlay.kind;
  await OpenPanelWindow(kind, paramsFromOverlay(overlay));
  closeEditorOverlay();
  uiStore.set({ undockedPanels: { ...uiStore.get().undockedPanels, [kind]: true } });
}

/** Undock the browser into a named window. */
export async function undockBrowserPanel() {
  const panel = uiStore.get().browserPanel;
  if (!panel?.projectId) return;
  await OpenPanelWindow("browser", { projectId: panel.projectId });
  closeBrowserPanel();
  uiStore.set({ undockedPanels: { ...uiStore.get().undockedPanels, browser: true } });
}

/** Undock a session into its own window. */
export async function undockSession(sessionId: string) {
  const id = sessionId.trim();
  if (!id) return;
  await OpenPanelWindow("session", { sessionId: id });
  uiStore.set({ undockedPanels: { ...uiStore.get().undockedPanels, session: true } });
}

export function clearUndockedFlag(kind: UndockKind) {
  const next = { ...uiStore.get().undockedPanels };
  delete next[kind];
  uiStore.set({ undockedPanels: next });
}

export async function redockPanel(kind: UndockKind) {
  await ClosePanelWindow(kind);
  clearUndockedFlag(kind);
}

export async function syncUndockedFlags() {
  const kinds: UndockKind[] = ["review", "diff", "browser", "session"];
  const undockedPanels: Record<string, boolean> = {};
  await Promise.all(
    kinds.map(async (kind) => {
      try {
        if (await IsPanelWindowOpen(kind)) undockedPanels[kind] = true;
      } catch {
        /* ignore */
      }
    })
  );
  uiStore.set({ undockedPanels });
}
