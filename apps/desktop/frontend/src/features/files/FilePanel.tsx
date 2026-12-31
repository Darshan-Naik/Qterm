import { lazy, Suspense, useCallback } from "react";
import { closeSessionPanes } from "@/lib/panes";
import type { FileTab } from "@/lib/panelTabs";
import { IN_PANEL_WINDOW, tabWindowKey } from "@/lib/panelWindow";
import { uiStore, useUI } from "@/store/ui";
import { ClosePanelWindow } from "../../../wailsjs/go/main/App";
import { patchTab, promotePanelTab } from "./open";

// Monaco is heavy; it loads the first time a file is opened.
const FileViewer = lazy(() => import("./FileViewer").then((m) => ({ default: m.FileViewer })));

/** A file's tab. */
export function FilePanel({ tabId, tab, shown }: { tabId: string; tab: FileTab; shown: boolean }) {
  const reveal = useUI((s) => s.tabStates[tabId]?.reveal);
  const source = useUI((s) => !!s.tabStates[tabId]?.source);
  const isFront = useCallback(() => uiStore.get().focusedSessionId === tabId, [tabId]);
  return (
    <div className="flex size-full min-h-0 min-w-0 flex-col bg-panel">
      <Suspense fallback={<div className="size-full bg-panel" />}>
        <FileViewer
          key={tabId}
          projectId={tab.projectId}
          repoPath={tab.repoPath}
          path={tab.path}
          reveal={reveal}
          shown={shown}
          isFront={isFront}
          source={source}
          onSource={(on) => patchTab(tabId, { source: on })}
          // An edited file's tab is there to stay.
          onEdited={() => promotePanelTab(tabId)}
          onClose={() => void (IN_PANEL_WINDOW ? ClosePanelWindow(tabWindowKey(tabId)) : closeSessionPanes(tabId))}
        />
      </Suspense>
    </div>
  );
}
