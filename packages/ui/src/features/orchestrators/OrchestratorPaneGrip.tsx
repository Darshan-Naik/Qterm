import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OrchestratorPaneId } from "./paneLayout";

export const ORCHESTRATOR_PANE_MIME = "application/x-qterm-orchestrator-pane";

/** Takes hold of a pane, to drop it on another and trade places. */
export function OrchestratorPaneGrip({ pane, className }: { pane: OrchestratorPaneId; className?: string }) {
  return (
    <span
      draggable
      title="Drag onto another pane to swap them"
      onDragStart={(e) => {
        e.dataTransfer.setData(ORCHESTRATOR_PANE_MIME, pane);
        e.dataTransfer.effectAllowed = "move";
      }}
      className={cn(
        "-ml-1.5 inline-flex h-6 w-4 shrink-0 cursor-grab items-center justify-center rounded text-muted-foreground/70 hover:text-foreground active:cursor-grabbing",
        className
      )}
    >
      <GripVertical className="size-3" />
    </span>
  );
}
