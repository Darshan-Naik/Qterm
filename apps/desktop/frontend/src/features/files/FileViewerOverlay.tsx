import { lazy, Suspense, useCallback } from "react";
import { X } from "lucide-react";
import { SaveLayout, SetFocusedSession } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { PaneContextMenu } from "@/features/panes/PaneContextMenu";
import { PaneTitle } from "@/features/panes/PaneTitle";
import { closeTab } from "@/lib/panes";
import { projectAccent } from "@/lib/projectColors";
import { currentScope, isUnbound, promotePreviewSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import {
  activateTabInPane,
  findFirstLeaf,
  findLeafBySession,
  leafTabs,
  uiStore,
  useUI,
} from "@/store/ui";
import { FileTabsStrip } from "./FileTabsStrip";
import { ExtensionPanelTabs } from "@/features/extensions/ExtensionPanelTabs";
import { fileTabId, setFileTabDirty } from "./open";

// Monaco is heavy; it loads the first time a file is opened.
const FileViewer = lazy(() => import("./FileViewer").then((m) => ({ default: m.FileViewer })));

export function FileViewerOverlay({
  projectId,
  repoPath,
  path,
  revealLine,
  revealColumn,
  revealToken,
}: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealColumn?: number;
  revealToken?: number;
}) {
  const splitTree = useUI((s) => s.splitTree);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const previewSessionId = useUI((s) => s.previewSessionId);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);

  const tabId = fileTabId({ projectId, repoPath, path });
  const handleDirtyChange = useCallback(
    (dirty: boolean) => setFileTabDirty(tabId, dirty),
    [tabId],
  );

  // Surface the focused pane's session tabs alongside all open file tabs so
  // switching back and forth between sessions and files keeps every tab open.
  const activeLeaf =
    (focusedSessionId ? findLeafBySession(splitTree, focusedSessionId) : null) ||
    (() => {
      const first = findFirstLeaf(splitTree);
      return first && first.type === "leaf" ? first : null;
    })();
  const sessionTabs = activeLeaf ? leafTabs(activeLeaf) : [];

  const handleSelectSessionTab = (sessionTabId: string) => {
    const cur = uiStore.get();
    let nextTree = cur.splitTree;
    if (activeLeaf && nextTree && sessionTabId !== activeLeaf.sessionId) {
      nextTree = activateTabInPane(nextTree, activeLeaf.id, sessionTabId);
    }
    const nextPreview = cur.previewSessionId === sessionTabId ? null : cur.previewSessionId;
    // Hide the file view without closing any open file tab; FileViewer stashes
    // unsaved edits on unmount and restores them when the tab is clicked again.
    uiStore.set({
      editorOverlay: null,
      splitTree: nextTree,
      previewSessionId: nextPreview,
      focusedPaneId: activeLeaf?.id ?? cur.focusedPaneId,
      focusedSessionId: sessionTabId,
    });
    void SetFocusedSession(sessionTabId);
    if (nextTree && nextTree !== cur.splitTree) {
      void SaveLayout(currentScope(), nextTree as any);
    }
  };

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-panel">
      <div className="relative flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)] titlebar-no-drag">
        <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]">
          {sessionTabs.map((sessionTabId, index) => {
            const tabSession = sessions.find((x) => x.id === sessionTabId);
            const tabProject =
              tabSession && !isUnbound(tabSession.projectId)
                ? projects.find((p) => p.id === tabSession.projectId)
                : undefined;
            const accentColor = tabProject?.color ? projectAccent(tabProject.color) : null;
            const inactiveTopAccent = accentColor
              ? `color-mix(in oklab, ${accentColor} 20%, transparent)`
              : "transparent";

            const tabNode = (
              <div
                key={sessionTabId}
                data-pane-tab={sessionTabId}
                className={cn(
                  "group/tab relative flex h-full min-w-0 max-w-[216px] shrink-0 cursor-pointer items-center gap-3 overflow-hidden bg-transparent px-3.5 text-xs tracking-[-0.005em] text-muted-foreground opacity-[0.62] shadow-[inset_-1px_0_0_var(--border)] transition-[background-color,color,opacity] duration-150 ease-out hover:bg-accent/35 hover:text-foreground hover:opacity-95 [font-feature-settings:'tnum','cv11']",
                  index > 0 &&
                    "-ml-px before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-px before:bg-border",
                )}
                onMouseDown={(e) => {
                  if (e.button === 1 && activeLeaf) {
                    e.preventDefault();
                    e.stopPropagation();
                    void closeTab(activeLeaf.id, sessionTabId);
                    return;
                  }
                  if (e.button === 0 && !(e.target as HTMLElement).closest("button")) {
                    handleSelectSessionTab(sessionTabId);
                  }
                }}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                  style={{ backgroundColor: inactiveTopAccent }}
                />
                <PaneTitle
                  sessionId={sessionTabId}
                  active={false}
                  focused={false}
                  italic={previewSessionId === sessionTabId}
                  onPromotePreview={() => promotePreviewSession(sessionTabId)}
                />
                {activeLeaf ? (
                  <WithTooltip label="Close tab" side="bottom">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void closeTab(activeLeaf.id, sessionTabId);
                      }}
                      onMouseDown={(e) => e.stopPropagation()}
                      aria-label="Close tab"
                      className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <X className="size-3" />
                    </button>
                  </WithTooltip>
                ) : null}
              </div>
            );

            return activeLeaf ? (
              <PaneContextMenu
                key={sessionTabId}
                paneId={activeLeaf.id}
                sessionId={sessionTabId}
                tabIndex={index}
                tabCount={sessionTabs.length}
              >
                {tabNode}
              </PaneContextMenu>
            ) : (
              tabNode
            );
          })}
          <FileTabsStrip hasPrecedingTabs={sessionTabs.length > 0} />
          <ExtensionPanelTabs hasPrecedingTabs />
        </div>
      </div>
      <div className="min-h-0 flex-1 bg-panel">
        <Suspense fallback={<div className="size-full bg-panel" />}>
          <FileViewer
            projectId={projectId}
            repoPath={repoPath}
            path={path}
            revealLine={revealLine}
            revealColumn={revealColumn}
            revealToken={revealToken}
            onDirtyChange={handleDirtyChange}
          />
        </Suspense>
      </div>
    </div>
  );
}
