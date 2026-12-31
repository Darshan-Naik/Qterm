import { drawerPaneOf } from "@/lib/terminalDrawerState";
import { formatDroppedPaths } from "@/lib/shellQuote";
import { findLeafBySession, uiStore } from "@/store/ui";
import { SetFocusedSession, WriteSession } from "../../../wailsjs/go/main/App";
import { focusTerminal } from "./terminalEntries";

function paneOf(sessionId: string): string | undefined {
  const s = uiStore.get();
  const pane = findLeafBySession(s.splitTree, sessionId)?.id;
  if (pane || !s.terminalDrawerOpen) return pane;
  return drawerPaneOf(s.terminalDrawerLayouts, sessionId)?.id;
}

/** Types paths dropped on a terminal at its prompt, quoted for the shell, and goes to it. */
export function dropPathsInTerminal(sessionId: string, paths: string[]) {
  const text = formatDroppedPaths(paths);
  if (!text) return;
  const focusedPaneId = paneOf(sessionId);
  uiStore.set({ ...(focusedPaneId ? { focusedPaneId } : null), focusedSessionId: sessionId });
  void SetFocusedSession(sessionId);
  focusTerminal(sessionId);
  void WriteSession(sessionId, text).catch(() => {});
}
