import { lazy, Suspense } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AppSidebar, ToolSidebar } from "@/features/sidebar";
import { BrowserSurface } from "@/features/browser";
import { WorkspaceBottomBar, WorkspaceTopBar, ZenTitleBar } from "@/features/chrome";
import { SplitGrid } from "@/features/panes";
import { TerminalDrawer } from "@/features/terminal";
import { AutomationsHost } from "@/features/automations";
import {
  ExtensionDialogHost,
  ExtensionPanelHost,
  ExtensionSidebar,
  ExtensionStyles,
  useOpenExtensionPanel,
} from "@/features/extensions";
import { MOTION_EASE } from "@/lib/motion";
import { useUI } from "@/store/ui";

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

export function WorkspaceLayout() {
  const overlay = useUI((s) => s.editorOverlay);
  const usageModalOpen = useUI((s) => s.usageModalOpen);
  // Primitive selector: zen must not subscribe the whole chrome tree to unrelated store churn.
  const zenMode = useUI((s) => s.zenMode);
  const extPanel = useOpenExtensionPanel();

  return (
    <div
      className="flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground"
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
                  key={`${overlay.kind}:${"path" in overlay ? overlay.path : overlay.projectId}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 4 }}
                  transition={{ duration: 0.17, ease: MOTION_EASE }}
                  className="absolute inset-0 z-20 flex min-h-0 min-w-0 bg-background"
                >
                  <Suspense fallback={<div className="size-full bg-background" />}>
                    {overlay.kind === "file" ? (
                      <FileViewerOverlay
                        projectId={overlay.projectId}
                        repoPath={overlay.repoPath}
                        path={overlay.path}
                        revealLine={overlay.revealLine}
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
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
          {zenMode ? null : <TerminalDrawer />}
        </div>
        <div className={zenMode ? "hidden" : "contents"}>
          <BrowserSurface />
        </div>
        <AnimatePresence initial={false}>
          {extPanel && !zenMode ? (
            <motion.div
              key="ext-panel"
              initial={{ width: 0, opacity: 0 }}
              animate={{ width: "auto", opacity: 1 }}
              exit={{ width: 0, opacity: 0 }}
              transition={{ duration: 0.2, ease: MOTION_EASE }}
              className="flex h-full shrink-0 overflow-hidden"
            >
              <div className="flex h-full w-[min(420px,40vw)] shrink-0 flex-col overflow-hidden">
                <ExtensionPanelHost />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className={zenMode ? "hidden" : "contents"}>
          <ToolSidebar />
        </div>
      </div>
      {zenMode ? null : <WorkspaceBottomBar />}
      {usageModalOpen ? (
        <Suspense fallback={null}>
          <UsageModal />
        </Suspense>
      ) : null}
      <AutomationsHost />
      <ExtensionDialogHost />
    </div>
  );
}
