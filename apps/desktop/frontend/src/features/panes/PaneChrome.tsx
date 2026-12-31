import { useEffect, useMemo, useRef, useState, type DragEvent, type WheelEvent } from "react";
import { ExtensionPanelTabs } from "@/features/extensions/ExtensionPanelTabs";
import { SaveLayout, SetFocusedSession } from "../../../wailsjs/go/main/App";
import { closeTab } from "@/lib/panes";
import {
  SESSION_DRAG_MIME,
  beginSessionDrag,
  dropTabOnTab,
  finishSessionDragFromPoint,
  getActiveSessionDragId,
  isSessionDrag,
  isSessionDragActive,
  markSessionDropHandled,
  readDraggedSessionId,
  subscribeSessionDrag,
  tabDropPlace,
  trackSessionDragPoint,
} from "@/lib/sessionDrag";
import { toggleSessionPin } from "@/lib/sessionPin";
import { currentScope, promotePreviewSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { viewportRect } from "@/lib/viewportRect";
import { activateTabInPane, findFirstLeaf, uiStore, useUI } from "@/store/ui";
import { promotePanelTab, togglePanelTabPin } from "@/features/files/open";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { isPanelTab } from "@/lib/panelTabs";
import { PaneContextMenu } from "./PaneContextMenu";
import { PaneTitle } from "./PaneTitle";
import { TabEnd } from "./TabEnd";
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
  const [dropMark, setDropMark] = useState<{ tabId: string; place: "before" | "after" } | null>(null);
  const sessions = useUI((s) => s.sessions);

  useEffect(() => {
    if (!dropMark) return;
    return subscribeSessionDrag(() => {
      if (!isSessionDragActive()) setDropMark(null);
    });
  }, [dropMark]);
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

  const onStripWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = stripRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  return (
    <div
      data-tab-strip=""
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
        onWheel={onStripWheel}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDropMark(null);
        }}
        className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]"
      >
        {orderedTabs.map((tabId, index) => {
          const front = tabId === sessionId;
          const menuOpen = openMenuTabId === tabId;
          const pinned = pinnedIds.has(tabId);
          const close = () => void closeTab(paneId, tabId);
          const mark = dropMark?.tabId === tabId ? dropMark.place : null;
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
                onDragEnd={() => {
                  setDropMark(null);
                  finishSessionDragFromPoint(tabId);
                }}
                onDragOver={(e) => {
                  if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
                  const dragged = getActiveSessionDragId();
                  if (dragged === tabId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  e.dataTransfer.dropEffect = "move";
                  trackSessionDragPoint(e.clientX, e.clientY);
                  setDropMark({ tabId, place: tabDropPlace(viewportRect(e.currentTarget), e.clientX) });
                }}
                onDrop={(e) => {
                  if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const dragged = readDraggedSessionId(e);
                  const place = tabDropPlace(viewportRect(e.currentTarget), e.clientX);
                  setDropMark(null);
                  if (!dragged || dragged === tabId) return;
                  markSessionDropHandled();
                  void dropTabOnTab(dragged, paneId, tabId, place);
                }}
                front={front}
                lit={paneActive || menuOpen}
                first={index === 0}
                color={tabColors.get(tabId) ?? (split && focused && front ? "var(--primary)" : undefined)}
                accentId={`pane-tab-accent-${paneId}`}
                onSelect={() => selectTab(tabId, true)}
                onKeep={isPanelTab(tabId) ? () => promotePanelTab(tabId) : undefined}
                onMiddleClick={pinned ? undefined : close}
              >
                {mark ? (
                  <span
                    aria-hidden
                    className={cn(
                      "pointer-events-none absolute inset-y-1 z-20 w-0.5 rounded-full bg-primary",
                      mark === "before" ? "left-0" : "right-0"
                    )}
                  />
                ) : null}
                <PaneTitle
                  sessionId={tabId}
                  active={menuOpen}
                  focused={front && paneActive}
                  italic={previewSessionId === tabId}
                  onPromotePreview={() => promotePreviewSession(tabId)}
                />
                <TabEnd tabId={tabId} onUnpin={pinned ? () => unpin(tabId) : undefined} onClose={close} />
              </TabFrame>
            </PaneContextMenu>
          );
        })}
        {showExtensionTabs ? <ExtensionPanelTabs hasPrecedingTabs /> : null}
      </div>
    </div>
  );
}
