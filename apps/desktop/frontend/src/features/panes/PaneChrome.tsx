import { useMemo, useRef, useState, type DragEvent } from "react";
import { ExtensionPanelTabs } from "@/features/extensions/ExtensionPanelTabs";
import { SaveLayout, SetFocusedSession } from "../../../wailsjs/go/main/App";
import { closeTab } from "@/lib/panes";
import {
  SESSION_DRAG_MIME,
  beginSessionDrag,
  finishSessionDragFromPoint,
} from "@/lib/sessionDrag";
import { toggleSessionPin } from "@/lib/sessionPin";
import { currentScope, promotePreviewSession } from "@/lib/sessions";
import { activateTabInPane, findFirstLeaf, uiStore, useUI } from "@/store/ui";
import { promotePanelTab, togglePanelTabPin } from "@/features/files/open";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { isPanelTab } from "@/lib/panelTabs";
import { PaneContextMenu } from "./PaneContextMenu";
import { PaneTitle } from "./PaneTitle";
import { PinnedTabButton } from "./PinnedTabButton";
import { TabCloseButton } from "./TabCloseButton";
import { TabFrame } from "./TabFrame";
import { useTabColors } from "./useTabColors";
import { onStripKeyDown, useTabStrip } from "./useTabStrip";

export { switchSessionView } from "./switchSessionView";

export function PaneChrome({
  paneId,
  sessionId,
  tabs,
}: {
  paneId: string;
  sessionId: string;
  tabs: string[];
}) {
  const [openMenuTabId, setOpenMenuTabId] = useState<string | null>(null);
  const sessions = useUI((s) => s.sessions);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const previewSessionId = useUI((s) => s.previewSessionId);
  const splitTree = useUI((s) => s.splitTree);
  const rawTabs = useMemo(() => (tabs.length > 0 ? tabs : [sessionId]), [tabs, sessionId]);
  const tabColors = useTabColors(rawTabs);
  const split = splitTree?.type === "split";
  const focused = focusedPaneId === paneId;
  const paneActive = focused || !split;
  const showExtensionTabs =
    paneActive || (!focusedPaneId && findFirstLeaf(splitTree)?.id === paneId);

  const stripRef = useRef<HTMLDivElement>(null);

  const selectTab = (tabId: string, promoteIfPreview: boolean) => {
    const cur = uiStore.get();
    let nextTree = cur.splitTree;
    if (nextTree && tabId !== sessionId) {
      nextTree = activateTabInPane(nextTree, paneId, tabId);
    }
    const nextPreview =
      promoteIfPreview && cur.previewSessionId === tabId ? null : cur.previewSessionId;
    uiStore.set({
      splitTree: nextTree,
      previewSessionId: nextPreview,
      focusedPaneId: paneId,
      focusedSessionId: tabId,
    });
    void SetFocusedSession(tabId);
    if (nextTree && nextTree !== cur.splitTree) {
      void SaveLayout(currentScope(), nextTree as any);
    }
  };

  const focusThisPane = () => {
    const cur = uiStore.get();
    if (cur.focusedPaneId !== paneId || cur.focusedSessionId !== sessionId) {
      uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
      void SetFocusedSession(sessionId);
    }
  };

  const onTabDragStart = (tabId: string) => (e: DragEvent) => {
    e.dataTransfer.setData(SESSION_DRAG_MIME, tabId);
    e.dataTransfer.setData("text/plain", `qterm-session:${tabId}`);
    e.dataTransfer.effectAllowed = "move";
    beginSessionDrag(tabId);
  };

  const tabStates = useUI((s) => s.tabStates);
  const pinnedIds = new Set([
    ...sessions.filter((s) => s.pinned).map((s) => s.id),
    ...rawTabs.filter((id) => tabStates[id]?.pinned),
  ]);
  const orderedTabs = [
    ...rawTabs.filter((id) => pinnedIds.has(id)),
    ...rawTabs.filter((id) => !pinnedIds.has(id)),
  ];

  useTabStrip(stripRef, orderedTabs.join(" "), sessionId);
  const unpin = (tabId: string) => {
    if (sessions.some((s) => s.id === tabId)) void toggleSessionPin(tabId);
    else togglePanelTabPin(tabId);
  };

  return (
    <div
      className="relative flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)] titlebar-no-drag"
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest("[data-pane-tab],[data-file-tab]")) return;
        focusThisPane();
      }}
    >
      <div
        ref={stripRef}
        role="tablist"
        aria-label="Tabs"
        onKeyDown={onStripKeyDown}
        className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]"
      >
        {orderedTabs.map((tabId, index) => {
          const front = tabId === sessionId;
          const menuOpen = openMenuTabId === tabId;
          const pinned = pinnedIds.has(tabId);
          const dirty = !!tabStates[tabId]?.dirty;
          const close = () => void closeTab(paneId, tabId);
          return (
            <PaneContextMenu
              key={tabId}
              paneId={paneId}
              sessionId={tabId}
              strip={{ ids: orderedTabs, pinned: pinnedIds }}
              onOpenChange={(open) => setOpenMenuTabId(open ? tabId : null)}
            >
              <TabFrame
                data-pane-tab={tabId}
                draggable={!isNewChatTab(tabId)}
                onDragStart={onTabDragStart(tabId)}
                onDragEnd={() => finishSessionDragFromPoint(tabId)}
                front={front}
                lit={paneActive || menuOpen}
                first={index === 0}
                color={tabColors.get(tabId) ?? (split && focused && front ? "var(--primary)" : undefined)}
                accentId={`pane-tab-accent-${paneId}`}
                onSelect={() => selectTab(tabId, true)}
                onKeep={isPanelTab(tabId) ? () => promotePanelTab(tabId) : undefined}
                onMiddleClick={pinned ? undefined : close}
              >
                <PaneTitle
                  sessionId={tabId}
                  active={menuOpen}
                  focused={front && paneActive}
                  italic={previewSessionId === tabId}
                  onPromotePreview={() => promotePreviewSession(tabId)}
                />
                {pinned ? (
                  <PinnedTabButton dirty={dirty} onUnpin={() => unpin(tabId)} />
                ) : (
                  <TabCloseButton dirty={dirty} onClose={close} />
                )}
              </TabFrame>
            </PaneContextMenu>
          );
        })}
        {showExtensionTabs ? <ExtensionPanelTabs hasPrecedingTabs /> : null}
      </div>
    </div>
  );
}
