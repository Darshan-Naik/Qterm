import {
  TERMINAL_DRAWER_PANE_ID,
  TERMINAL_DRAWER_SPLIT_PANE_ID,
} from "@/lib/terminalDrawerState";
import { parsePanelTab } from "@/lib/panelTabs";
import { findFirstLeaf, uiStore } from "@/store/ui";
import { FindHandlerRegistry, type FindSurface } from "./findControllerCore";

export type { FindSurface };

const registry = new FindHandlerRegistry();

/**
 * Register a surface-specific Cmd+F handler (e.g. Monaco editor, diff viewer,
 * markdown preview, browser panel, or pull request). Returns an
 * unregister cleanup.
 */
export function registerFindHandler(
  surface: FindSurface,
  open: () => boolean | void,
  isActive?: () => boolean,
): () => void {
  return registry.register(surface, open, isActive);
}

/**
 * Open (or refocus) find on the currently active surface:
 * 1. Open searchable modal
 * 2. The file, diff, review or pull request tab in front
 * 3. Built-in browser when focused
 * 4. Focused session (chat timeline, main terminal, or bottom terminal drawer)
 * 5. Open browser panel fallback when no session is focused
 */
export function triggerAppFind(opts?: { dedupMs?: number }): boolean {
  const dedupMs = opts?.dedupMs ?? 40;
  if (registry.shouldDebounce(Date.now(), dedupMs)) return false;

  // 1. Searchable dialog/modal on top of everything else.
  if (registry.trySurface("modal")) return true;

  const cur = uiStore.get();
  if (cur.appMode !== "workspace") return false;

  // 2. The file, diff, review, pull request or browser tab in front.
  const frontPanel = parsePanelTab(cur.focusedSessionId);
  if (frontPanel) {
    return registry.trySurface(frontPanel.kind === "browser" ? "browser" : "editor", true);
  }

  // 3. Built-in browser when the user is interacting with it.
  if (registry.trySurface("browser", true)) return true;

  // 4. Focused session: bottom terminal drawer, main terminal, or chat.
  let targetSessionId: string | null = null;
  if (
    cur.focusedPaneId === TERMINAL_DRAWER_SPLIT_PANE_ID &&
    cur.terminalDrawerOpen &&
    cur.terminalDrawerSplitId
  ) {
    targetSessionId = cur.terminalDrawerSplitId;
  } else if (
    cur.focusedPaneId === TERMINAL_DRAWER_PANE_ID &&
    cur.terminalDrawerOpen &&
    cur.terminalDrawerActiveId
  ) {
    targetSessionId = cur.terminalDrawerActiveId;
  } else if (
    cur.focusedSessionId &&
    cur.sessions.some((s) => s.id === cur.focusedSessionId)
  ) {
    targetSessionId = cur.focusedSessionId;
  } else {
    const first = findFirstLeaf(cur.splitTree);
    if (first?.type === "leaf" && first.sessionId) targetSessionId = first.sessionId;
    else if (cur.terminalDrawerOpen && cur.terminalDrawerActiveId) {
      targetSessionId = cur.terminalDrawerActiveId;
    }
  }

  if (targetSessionId) {
    uiStore.set({
      focusedSessionId: targetSessionId,
      terminalFindOpen: true,
      terminalFindFocusToken: cur.terminalFindFocusToken + 1,
      paletteOpen: false,
      quickOpen: false,
      agentSessionsOpen: false,
      snippetsOpen: false,
      sessionSearchOpen: false,
    });
    return true;
  }

  // 5. Fallback: if a browser panel or a diff in its own window is open without a session.
  if (registry.trySurface("editor")) return true;
  if (registry.trySurface("browser")) return true;
  return false;
}
