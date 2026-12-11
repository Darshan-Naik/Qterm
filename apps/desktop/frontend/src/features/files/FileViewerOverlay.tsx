import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { closeEditorOverlay } from "./open";
import { FileViewer } from "./FileViewer";

export function FileViewerOverlay({
  projectId,
  path,
  revealLine,
  revealToken,
}: {
  projectId: string | null;
  path: string;
  revealLine?: number;
  revealToken?: number;
}) {
  const name = path.split("/").pop() || path;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{path}</p>
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          title="Close"
          onClick={() => closeEditorOverlay()}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <FileViewer
          projectId={projectId}
          path={path}
          revealLine={revealLine}
          revealToken={revealToken}
        />
      </div>
    </div>
  );
}
