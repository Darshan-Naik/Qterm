import { lazy, Suspense, useCallback } from "react";
import type { FileTab } from "@/lib/panelTabs";
import { uiStore, useUI } from "@/store/ui";
import { setFileTabDirty } from "./open";

// Monaco is heavy; it loads the first time a file is opened.
const FileViewer = lazy(() => import("./FileViewer").then((m) => ({ default: m.FileViewer })));

/** A file's tab. */
export function FilePanel({ tabId, tab }: { tabId: string; tab: FileTab }) {
  const reveal = useUI((s) => s.tabStates[tabId]?.reveal);
  const onDirtyChange = useCallback((dirty: boolean) => setFileTabDirty(tabId, dirty), [tabId]);
  const isFront = useCallback(() => uiStore.get().focusedSessionId === tabId, [tabId]);
  return (
    <div className="flex size-full min-h-0 min-w-0 flex-col bg-panel">
      <Suspense fallback={<div className="size-full bg-panel" />}>
        <FileViewer
          projectId={tab.projectId}
          repoPath={tab.repoPath}
          path={tab.path}
          revealLine={reveal?.line}
          revealColumn={reveal?.column}
          revealToken={reveal?.token}
          onDirtyChange={onDirtyChange}
          isFront={isFront}
        />
      </Suspense>
    </div>
  );
}
