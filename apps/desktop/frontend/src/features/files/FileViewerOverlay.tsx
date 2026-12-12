import { useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirm } from "@/lib/confirm";
import { closeEditorOverlay } from "./open";
import { FileViewer } from "./FileViewer";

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
  const dirtyRef = useRef(false);
  const name = path.split("/").pop() || path;

  const handleClose = async () => {
    if (dirtyRef.current) {
      const discard = await confirm({
        title: `Discard unsaved changes to ${name}?`,
        description: "Your edits haven't been saved yet.",
        confirmLabel: "Discard",
        destructive: true,
      });
      if (!discard) return;
    }
    closeEditorOverlay();
  };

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
          title="Close (Esc)"
          aria-label="Close file viewer"
          onClick={() => void handleClose()}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="min-h-0 flex-1">
        <FileViewer
          projectId={projectId}
          repoPath={repoPath}
          path={path}
          revealLine={revealLine}
          revealToken={revealToken}
          onDirtyChange={(next) => {
            dirtyRef.current = next;
          }}
        />
      </div>
    </div>
  );
}
