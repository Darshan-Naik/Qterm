import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { ExtensionPanelTabs } from "@/features/extensions/ExtensionPanelTabs";
import { motion } from "motion/react";
import { Pin, X } from "lucide-react";
import { SaveLayout, SetFocusedSession } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { closeTab } from "@/lib/panes";
import {
  SESSION_DRAG_MIME,
  beginSessionDrag,
  finishSessionDragFromPoint,
} from "@/lib/sessionDrag";
import { toggleSessionPin } from "@/lib/sessionPin";
import { currentScope, promotePreviewSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { activateTabInPane, findFirstLeaf, uiStore, useUI } from "@/store/ui";
import { FileTabsStrip } from "@/features/files/FileTabsStrip";
import { fileTabId } from "@/features/files/open";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { isWorkspaceTab } from "@/lib/workspaceTabs";
import { PaneContextMenu } from "./PaneContextMenu";
import { PaneTitle } from "./PaneTitle";
import { useTabColors } from "./useTabColors";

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
  const showFileTabs =
    paneActive || (!focusedPaneId && findFirstLeaf(splitTree)?.id === paneId);

  // A tab brought forward from elsewhere may sit past the edge of a full strip.
  const stripRef = useRef<HTMLDivElement>(null);
  const shownFileId = useUI((s) => (showFileTabs && s.editorOverlay?.kind === "file" ? fileTabId(s.editorOverlay) : null));
  useEffect(() => {
    const tab = [...(stripRef.current?.querySelectorAll<HTMLElement>("[data-pane-tab],[data-file-tab]") ?? [])].find(
      (el) => (shownFileId ? el.dataset.fileTab === shownFileId : el.dataset.paneTab === sessionId)
    );
    tab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [sessionId, shownFileId, tabs.length]);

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

  const pinnedIds = new Set(sessions.filter((s) => s.pinned).map((s) => s.id));
  const orderedTabs = [
    ...rawTabs.filter((id) => pinnedIds.has(id)),
    ...rawTabs.filter((id) => !pinnedIds.has(id)),
  ];

  return (
    <div
      className="relative flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)] titlebar-no-drag"
      onMouseDown={(e) => {
        if ((e.target as HTMLElement).closest("[data-pane-tab],[data-file-tab]")) return;
        focusThisPane();
      }}
    >
      <div ref={stripRef} className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]">
        {orderedTabs.map((tabId, index) => {
          const isActiveTab = tabId === sessionId;
          const isPreview = previewSessionId === tabId;
          const menuOpen = openMenuTabId === tabId;
          const tabSession = sessions.find((x) => x.id === tabId);
          const accentColor = tabColors.get(tabId);

          const inactiveTopAccent = accentColor
            ? `color-mix(in oklab, ${accentColor} 20%, transparent)`
            : "transparent";
          const activeTopAccent = accentColor
            ? paneActive
              ? accentColor
              : `color-mix(in oklab, ${accentColor} 45%, transparent)`
            : split && focused
              ? "var(--primary)"
              : "transparent";

          return (
            <PaneContextMenu
              key={tabId}
              paneId={paneId}
              sessionId={tabId}
              tabIndex={index}
              tabCount={orderedTabs.length}
              onOpenChange={(open) => setOpenMenuTabId(open ? tabId : null)}
            >
              <div
                data-pane-tab={tabId}
                draggable={!isNewChatTab(tabId) && !isWorkspaceTab(tabId)}
                onDragStart={onTabDragStart(tabId)}
                onDragEnd={() => finishSessionDragFromPoint(tabId)}
                className={cn(
                  "group/tab relative flex h-full min-w-0 max-w-[216px] shrink-0 cursor-pointer items-center gap-3 overflow-hidden px-3.5 text-xs tracking-[-0.005em] shadow-[inset_-1px_0_0_var(--border)] transition-[background-color,color,opacity] duration-150 ease-out [font-feature-settings:'tnum','cv11']",
                  index > 0 &&
                    "-ml-px before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-border",
                  isActiveTab
                    ? paneActive || menuOpen
                      ? "bg-panel text-foreground"
                      : "bg-panel text-foreground/75 hover:text-foreground"
                    : "bg-transparent text-muted-foreground opacity-[0.62] hover:bg-accent/35 hover:text-foreground hover:opacity-95"
                )}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    e.stopPropagation();
                    void closeTab(paneId, tabId);
                    return;
                  }
                  if (e.button === 0 && !(e.target as HTMLElement).closest("button")) {
                    // Clicking a tab in the strip activates it and promotes it out of preview.
                    selectTab(tabId, true);
                  }
                }}
              >
                {isActiveTab ? (
                  <motion.span
                    layoutId={`pane-tab-accent-${paneId}`}
                    aria-hidden
                    transition={MOTION_SPRING_PILL}
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                    style={{ backgroundColor: activeTopAccent }}
                  />
                ) : (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-colors duration-150"
                    style={{ backgroundColor: inactiveTopAccent }}
                  />
                )}
                <PaneTitle
                  key={tabId}
                  sessionId={tabId}
                  active={menuOpen}
                  focused={isActiveTab && paneActive}
                  italic={isPreview}
                  onPromotePreview={() => promotePreviewSession(tabId)}
                />

                {tabSession?.pinned ? (
                  <WithTooltip label="Unpin tab" side="bottom">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleSessionPin(tabId);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label="Unpin tab"
                      className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Pin className="size-3" />
                    </button>
                  </WithTooltip>
                ) : (
                  <WithTooltip label="Close tab" shortcut={TerminalShortcuts.close.label} side="bottom">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void closeTab(paneId, tabId);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label="Close tab"
                      className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </WithTooltip>
                )}
              </div>
            </PaneContextMenu>
          );
        })}
        {showFileTabs ? <FileTabsStrip hasPrecedingTabs={orderedTabs.length > 0} /> : null}
        {showFileTabs ? <ExtensionPanelTabs hasPrecedingTabs /> : null}
      </div>
    </div>
  );
}
