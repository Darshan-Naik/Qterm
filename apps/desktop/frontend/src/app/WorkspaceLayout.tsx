import { AppSidebar } from "@/features/sidebar";
import { WorkspaceBottomBar, WorkspaceTopBar } from "@/features/chrome";
import { SplitGrid } from "@/features/panes";
import { FileViewerOverlay } from "@/features/files";
import { DiffViewerOverlay } from "@/features/diff";
import { ChangesReviewPanel } from "@/features/review";
import { useUI } from "@/store/ui";

export function WorkspaceLayout() {
  const overlay = useUI((s) => s.editorOverlay);

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground">
      <WorkspaceTopBar />
      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        <AppSidebar />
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
      </div>
      <WorkspaceBottomBar />
    </div>
  );
}
