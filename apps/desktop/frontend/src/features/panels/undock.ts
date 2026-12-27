import { ClosePanelWindow, OpenPanelWindow } from "../../../wailsjs/go/main/App";
import { uiStore } from "@/store/store";

export type UndockKind = "review" | "diff" | "browser" | "session" | `session:${string}` | `tab:${string}`;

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
