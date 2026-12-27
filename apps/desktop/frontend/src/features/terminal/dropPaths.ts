import {
  TERMINAL_DRAWER_PANE_ID,
  TERMINAL_DRAWER_SPLIT_PANE_ID,
} from "@/lib/terminalDrawerState";
import { formatDroppedPaths } from "@/lib/shellQuote";
import { findLeafBySession, uiStore } from "@/store/ui";
import { SetFocusedSession, WriteSession } from "../../../wailsjs/go/main/App";
import { focusTerminal } from "./sessionTerminals";

function paneOf(sessionId: string): string | undefined {
  const s = uiStore.get();
  const pane = findLeafBySession(s.splitTree, sessionId)?.id;
  if (pane || !s.terminalDrawerOpen) return pane;
  if (s.terminalDrawerActiveId === sessionId) return TERMINAL_DRAWER_PANE_ID;
  return s.terminalDrawerSplitId === sessionId ? TERMINAL_DRAWER_SPLIT_PANE_ID : undefined;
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
