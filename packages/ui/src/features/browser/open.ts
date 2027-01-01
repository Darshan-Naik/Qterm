import { closeWorkspaceTab, openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { panelTabId, parsePanelTab } from "@/lib/panelTabs";
import { currentScope, isUnbound } from "@/lib/sessions";
import { NEW_CHAT_TAB_ID } from "@/features/new-chat/newChatTab";
import {
  addTabBehind,
  collectSessionIds,
  findFirstLeaf,
  findLeafBySession,
  leaf,
  openTabInPane,
  splitPane,
  type SplitNode,
} from "@/store/ui";
import { uiStore } from "@/store/store";
import { SaveLayout } from "../../../wailsjs/go/main/App";
import { openInBrowserTab } from "./actions";
import { focusAddress } from "./addressFocus";

export function browserTabId(projectId: string, tabId?: string): string {
  return panelTabId({ kind: "browser", projectId, tabId });
}

/** Focus or open a specific browser page as its own workspace tab. */
export function openBrowserTab(projectId: string, tabId?: string) {
  uiStore.set({
    paletteOpen: false,
    quickOpen: false,
    agentSessionsOpen: false,
    sessionSearchOpen: false,
    terminalFindOpen: false,
  });
  openWorkspaceTab(browserTabId(projectId, tabId), isUnbound(projectId) ? null : projectId);
}

/** Create a new browser page and open it as its own workspace tab. */
export async function openNewBrowserTab(projectId: string, input = "about:blank") {
  const tab = await openInBrowserTab(projectId, input);
  if (!tab?.id) return;
  openBrowserTab(projectId, tab.id);
  if (input === "about:blank") focusAddress(tab.id);
}

/** Open a specific browser page if given, else a new browser tab. */
export function openBrowserPanel(projectId: string, tabId?: string) {
  if (tabId) {
    openBrowserTab(projectId, tabId);
    return;
  }
  void openNewBrowserTab(projectId);
}

/**
 * Puts a page an agent opened where the user can get to it, without taking them
 * to it: a tab behind what is in front, in the pane of the agent's own session.
 * To be watched (`split`), it goes beside the chat, in a pane that shows this
 * project's pages already or else a new one.
 */
export function showAgentPage(page: { projectId: string; tabId: string; sessionId?: string; split?: boolean }) {
  const { projectId, sessionId, split } = page;
  const panelId = browserTabId(projectId, page.tabId);
  const s = uiStore.get();
  if (findLeafBySession(s.splitTree, panelId)) return;
  // With nothing open the New tab is what the user is looking at.
  const tree = s.splitTree ?? leaf(NEW_CHAT_TAB_ID);
  const front =
    findLeafBySession(tree, s.focusedSessionId ?? "") ?? findFirstLeaf(tree)!;
  let next: SplitNode;
  if (split && s.splitTree) {
    const beside = collectSessionIds(tree)
      .filter((id) => {
        const tab = parsePanelTab(id);
        return tab?.kind === "browser" && tab.projectId === projectId;
      })
      .map((id) => findLeafBySession(tree, id))
      .find((pane) => pane && pane.id !== front.id);
    next = beside
      ? openTabInPane(tree, beside.id, panelId)
      : splitPane(tree, front.id, "horizontal", panelId, "after");
  } else {
    const own = sessionId ? findLeafBySession(tree, sessionId) : null;
    next = addTabBehind(tree, (own ?? front).id, panelId);
  }
  uiStore.set({
    splitTree: next,
    ...(s.splitTree ? {} : { focusedPaneId: front.id, focusedSessionId: NEW_CHAT_TAB_ID }),
  });
  void SaveLayout(currentScope(), next as never);
}

/** Toggle the focused browser tab for a project, or open a new one. */
export function toggleBrowserPanel(projectId: string): boolean {
  const s = uiStore.get();
  const focused = parsePanelTab(s.focusedSessionId);
  if (focused?.kind === "browser" && focused.projectId === projectId && s.focusedSessionId) {
    closeWorkspaceTab(s.focusedSessionId);
    return false;
  }
  openBrowserPanel(projectId);
  return true;
}
