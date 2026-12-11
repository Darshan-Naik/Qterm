import { PanelLeftClose, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUI } from "@/store/ui";
import { closeEditorOverlay } from "@/features/files/open";
import { undockEditorOverlay } from "@/features/panels";
import { DiffView } from "./DiffView";

export function DiffViewerOverlay({
  projectId,
  path,
  staged,
  commit,
  oldPath,
  base,
  undocked = false,
}: {
  projectId: string;
  path: string;
  staged: boolean;
  commit?: string;
  oldPath?: string;
  base?: string;
  undocked?: boolean;
}) {
  const projectPath = useUI((s) => s.projects.find((p) => p.id === projectId)?.path ?? "");
  const name = path.split("/").pop() || path;

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-background">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{name}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {staged ? "Staged" : "Working tree"}
            {commit ? ` · ${commit.slice(0, 7)}` : ""}
            {" · "}
            {path}
          </p>
        </div>
        {!undocked ? (
          <>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              title="Open in window"
              onClick={() => void undockEditorOverlay()}
            >
              <PanelLeftClose className="size-3.5" />
            </Button>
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
          </>
        ) : null}
      </div>
      <div className="min-h-0 flex-1">
        {projectPath ? (
          <DiffView
            projectPath={projectPath}
            path={path}
            staged={staged}
            commit={commit}
            oldPath={oldPath}
            base={base}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-[12px] text-muted-foreground">
            Project not found
          </div>
        )}
      </div>
    </div>
  );
}
