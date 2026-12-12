import { lazy, Suspense } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { closeEditorOverlayGuarded } from "./unsaved";

// Monaco is heavy; it loads the first time a file is opened.
const FileViewer = lazy(() => import("./FileViewer").then((m) => ({ default: m.FileViewer })));

export function FileViewerOverlay({
  projectId,
  repoPath,
  path,
  revealLine,
  revealToken,
}: {
  projectId: string | null;
  repoPath?: string;
  path: string;
  revealLine?: number;
  revealToken?: number;
}) {
  const name = path.split("/").pop() || path;
  const handleClose = () => closeEditorOverlayGuarded();

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{path}</p>
        </div>
        <WithTooltip label="Close (Esc)">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7"
            aria-label="Close file viewer"
            onClick={() => void handleClose()}
          >
            <X className="size-3.5" />
          </Button>
        </WithTooltip>
      </div>
      <div className="min-h-0 flex-1">
        <Suspense fallback={null}>
          <FileViewer
            projectId={projectId}
            repoPath={repoPath}
            path={path}
            revealLine={revealLine}
            revealToken={revealToken}
          />
        </Suspense>
      </div>
    </div>
  );
}
