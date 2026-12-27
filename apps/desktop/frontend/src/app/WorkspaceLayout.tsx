import { lazy, Suspense } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CrashNote } from "@/components/CrashNote";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppSidebar, ToolSidebar } from "@/features/sidebar";
import { BrowserSurface } from "@/features/browser";
import { BarsProvider } from "@/features/bars";
import { WorkspaceBottomBar, WorkspaceTopBar, ZenTitleBar } from "@/features/chrome";
import { RunScriptPaletteHost } from "@/features/run-script/RunScriptPaletteHost";
import { SplitGrid, WorkspaceTabSync } from "@/features/panes";
import { TerminalDrawer } from "@/features/terminal";
import { AutomationsHost } from "@/features/automations";
import {
  ExtensionDialogHost,
  ExtensionPanelHost,
  ExtensionSidebar,
  ExtensionStyles,
} from "@/features/extensions";
import { MOTION_EASE } from "@/lib/motion";
import { useUI, type EditorOverlayState } from "@/store/ui";

// Heavy editor/diff/review/usage overlays load on demand so initial workspace paint stays fast.
const FileViewerOverlay = lazy(() =>
  import("@/features/files/FileViewerOverlay").then((m) => ({ default: m.FileViewerOverlay })),
);
const DiffViewerOverlay = lazy(() =>
  import("@/features/diff/DiffViewerOverlay").then((m) => ({ default: m.DiffViewerOverlay })),
);
const ChangesReviewPanel = lazy(() =>
  import("@/features/review/ChangesReviewPanel").then((m) => ({ default: m.ChangesReviewPanel })),
);
const UsageModal = lazy(() =>
  import("@/features/usage/UsageModal").then((m) => ({ default: m.UsageModal })),
);

/** Another checkout of the project is another place, even at the same path. */
function overlayKey(overlay: EditorOverlayState): string {
  const at = "path" in overlay ? overlay.path : overlay.projectId;
  return `${overlay.repoPath ?? ""}:${at}`;
}

export function WorkspaceLayout() {
  const overlay = useUI((s) => s.editorOverlay);
  const usageModalOpen = useUI((s) => s.usageModalOpen);
  // Primitive selector: zen must not subscribe the whole chrome tree to unrelated store churn.
  const zenMode = useUI((s) => s.zenMode);

  return (
    <BarsProvider>
      <div
        className="relative flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground"
        data-zen={zenMode ? "on" : "off"}
      >
        <ExtensionStyles scope="app" />
        {zenMode ? <ZenTitleBar /> : <WorkspaceTopBar />}
        <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {/* Keep the sidebar mounted (hidden) so project/session rows do not remount on zen exit. */}
          <div className={zenMode ? "hidden" : "contents"}>
            <AppSidebar />
            <ExtensionSidebar />
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
              <SplitGrid />
              <AnimatePresence>
                {overlay ? (
                  <motion.div
                    key={`${overlay.kind}:${overlayKey(overlay)}`}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.14, ease: MOTION_EASE }}
                    className="absolute inset-0 z-20 flex min-h-0 min-w-0 bg-panel"
                  >
                    <ErrorBoundary
                      name="An editor"
                      resetKey={`${overlay.kind}:${overlayKey(overlay)}`}
                      fallback={(error, retry) => (
                        <CrashNote title="This couldn't be shown" error={error} onRetry={retry} />
                      )}
                    >
                      <Suspense fallback={<div className="size-full bg-panel" />}>
                        {overlay.kind === "file" ? (
                          <FileViewerOverlay
                            projectId={overlay.projectId}
                            repoPath={overlay.repoPath}
                            path={overlay.path}
                            revealLine={overlay.revealLine}
                            revealColumn={overlay.revealColumn}
                            revealToken={overlay.revealToken}
                          />
                        ) : null}
                        {overlay.kind === "diff" ? (
                          <DiffViewerOverlay
                            projectId={overlay.projectId}
                            repoPath={overlay.repoPath}
                            path={overlay.path}
                            staged={overlay.staged}
                            commit={overlay.commit}
                            oldPath={overlay.oldPath}
                            base={overlay.base}
                          />
                        ) : null}
                        {overlay.kind === "review" ? (
                          <ChangesReviewPanel projectId={overlay.projectId} repoPath={overlay.repoPath} />
                        ) : null}
                      </Suspense>
                    </ErrorBoundary>
                  </motion.div>
                ) : null}
              </AnimatePresence>
              <ExtensionPanelHost />
            </div>
            {zenMode ? null : <TerminalDrawer />}
          </div>
          <div className={zenMode ? "hidden" : "contents"}>
            <BrowserSurface />
          </div>
          <div className={zenMode ? "hidden" : "contents"}>
            <ErrorBoundary name="The tools panel">
              <ToolSidebar />
            </ErrorBoundary>
          </div>
        </div>
        {zenMode ? null : <WorkspaceBottomBar />}
        {usageModalOpen ? (
          <Suspense fallback={null}>
            <UsageModal />
          </Suspense>
        ) : null}
        <AutomationsHost />
        <RunScriptPaletteHost />
        <WorkspaceTabSync />
        <ExtensionDialogHost />
      </div>
    </BarsProvider>
  );
}
