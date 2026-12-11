import { AppSidebar } from "@/features/sidebar";
import { ExtensionSidebar } from "@/features/extensions";
import { SplitGrid } from "@/features/panes";
import { FilesPanel, FileViewerOverlay } from "@/features/files";
import { BrowserPanel } from "@/features/browser";
import { DiffViewerOverlay } from "@/features/diff";
import { ChangesReviewPanel } from "@/features/review";
import { useUI } from "@/store/ui";

export function WorkspaceLayout() {
  const filesPanel = useUI((s) => s.filesPanel);
  const browserPanel = useUI((s) => s.browserPanel);
  const overlay = useUI((s) => s.editorOverlay);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 bg-background text-foreground">
      <AppSidebar />
      {filesPanel ? <FilesPanel /> : null}
      {browserPanel ? <BrowserPanel /> : null}
      <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        <SplitGrid />
        {overlay ? (
          <div className="absolute inset-0 z-20 flex min-h-0 min-w-0 bg-background">
            {overlay.kind === "file" ? (
              <FileViewerOverlay
                projectId={overlay.projectId}
                path={overlay.path}
                revealLine={overlay.revealLine}
                revealToken={overlay.revealToken}
              />
            ) : null}
            {overlay.kind === "diff" ? (
              <DiffViewerOverlay
                projectId={overlay.projectId}
                path={overlay.path}
                staged={overlay.staged}
                commit={overlay.commit}
                oldPath={overlay.oldPath}
                base={overlay.base}
              />
            ) : null}
            {overlay.kind === "review" ? (
              <ChangesReviewPanel projectId={overlay.projectId} />
            ) : null}
          </div>
        ) : null}
      </div>
      <ExtensionSidebar />
    </div>
  );
}
