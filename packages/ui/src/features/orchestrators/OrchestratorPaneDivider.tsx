import { useDragResize } from "@/hooks/useDragResize";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { MIN_ORCHESTRATOR_PANE, type OrchestratorPaneId } from "./paneLayout";

type OrchestratorPaneDividerProps = {
  /** The widths of the panes on either side now, in px. */
  measure: () => { left: number; right: number };
  onResize: (share: number) => void;
  onEnd: (share: number) => void;
  order: number;
  /** The pane to its right, which it glides along with. */
  before: OrchestratorPaneId;
};

/** The edge between two panes, dragged to give one more of the width they share. */
export function OrchestratorPaneDivider({ measure, onResize, onEnd, order, before }: OrchestratorPaneDividerProps) {
  const total = () => {
    const { left, right } = measure();
    return left + right;
  };
  const shareOf = (width: number) => {
    const both = total();
    return both > 0 ? width / both : 0.5;
  };
  const { onPointerDown, resizing } = useDragResize({
    axis: "x",
    min: MIN_ORCHESTRATOR_PANE,
    max: () => Math.max(MIN_ORCHESTRATOR_PANE, total() - MIN_ORCHESTRATOR_PANE),
    getValue: () => measure().left,
    onChange: (width) => onResize(shareOf(width)),
    onEnd: (width) => onEnd(shareOf(width)),
  });
  return (
    <div style={{ order }} className="relative z-10 w-px shrink-0 bg-border/70" {...vtKey(`team-divider-${before}`)}>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panes"
        onPointerDown={onPointerDown}
        className={cn(
          "absolute inset-y-0 -left-1 w-2 cursor-col-resize transition-colors hover:bg-primary/30",
          resizing && "bg-primary/50"
        )}
      />
    </div>
  );
}
