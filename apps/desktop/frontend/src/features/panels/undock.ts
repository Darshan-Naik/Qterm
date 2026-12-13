import {
  ClosePanelWindow,
  IsPanelWindowOpen,
  OpenPanelWindow,
} from "../../../wailsjs/go/main/App";
import { closeEditorOverlay } from "@/features/files/open";
import { uiStore } from "@/store/store";
import type { EditorOverlayState } from "@/store/types";

export type UndockKind = "review" | "diff" | "browser" | "session" | `session:${string}`;

export function sessionUndockKey(sessionId: string): `session:${string}` {
  return `session:${sessionId.trim()}`;
}

export function isSessionUndocked(
  undockedPanels: Record<string, boolean>,
  sessionId: string
): boolean {
  const id = sessionId.trim();
  return id ? Boolean(undockedPanels[sessionUndockKey(id)]) : false;
}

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

/** Move the browser's current page into its own window (the page keeps its state). */
export async function undockBrowserPanel() {
  const panel = uiStore.get().browserPanel;
  if (!panel?.projectId) return;
  const { popOutActiveTab } = await import("@/features/browser/actions");
  await popOutActiveTab(panel.projectId);
}

/** Undock a session into its own window, keyed per session so multiple can stay open. */
export async function undockSession(sessionId: string) {
  const id = sessionId.trim();
  if (!id) return;
  const key = sessionUndockKey(id);
  await OpenPanelWindow(key, { sessionId: id });
  uiStore.set({ undockedPanels: { ...uiStore.get().undockedPanels, [key]: true } });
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
  const cur = uiStore.get();
  const keys = new Set<UndockKind>(["review", "diff", "browser", "session"]);
  for (const s of cur.sessions) {
    const id = s.id?.trim();
    if (id) keys.add(sessionUndockKey(id));
  }
  for (const k of Object.keys(cur.undockedPanels)) {
    if (k.startsWith("session:")) keys.add(k as `session:${string}`);
  }
  const undockedPanels: Record<string, boolean> = {};
  await Promise.all(
    Array.from(keys).map(async (key) => {
      try {
        if (await IsPanelWindowOpen(key)) undockedPanels[key] = true;
      } catch {
        /* ignore */
      }
    })
  );
  uiStore.set({ undockedPanels });
}
