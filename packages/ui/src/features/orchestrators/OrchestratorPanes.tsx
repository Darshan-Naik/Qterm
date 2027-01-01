import { useRef, useState, type DragEvent, type ReactNode, type RefObject } from "react";
import { cn } from "@/lib/utils";
import { vtKey } from "@/lib/viewTransition";
import { ORCHESTRATOR_PANE_MIME } from "./OrchestratorPaneGrip";
import { OrchestratorPaneDivider } from "./OrchestratorPaneDivider";
import {
  resizePanes,
  swapPanes,
  type OrchestratorPaneId,
  type OrchestratorViewLayout,
} from "./paneLayout";

type OrchestratorPanesProps = {
  /** What the panes glide within as they come, go and trade places. */
  scopeRef: RefObject<HTMLDivElement | null>;
  layout: OrchestratorViewLayout;
  onResize: (sizes: OrchestratorViewLayout["sizes"]) => void;
  onReorder: (order: OrchestratorPaneId[]) => void;
  panes: Record<OrchestratorPaneId, ReactNode>;
};

const PANES: OrchestratorPaneId[] = ["graph", "chat", "log"];

/**
 * The panes on show, side by side. Widths being dragged live here, so the panes
 * themselves aren't drawn again for each step, and the order is CSS, so moving
 * a pane keeps its scroll and what is typed in it.
 */
export function OrchestratorPanes({ scopeRef, layout, onResize, onReorder, panes }: OrchestratorPanesProps) {
  const els = useRef<Partial<Record<OrchestratorPaneId, HTMLDivElement | null>>>({});
  const [dragged, setDragged] = useState<OrchestratorViewLayout["sizes"] | null>(null);
  const [over, setOver] = useState<OrchestratorPaneId | null>(null);
  const sizes = dragged ?? layout.sizes;
  const shown = layout.order.filter((id) => layout[id]);

  const isPaneDrag = (e: DragEvent) => e.dataTransfer.types.includes(ORCHESTRATOR_PANE_MIME);
  const onDrop = (e: DragEvent, target: OrchestratorPaneId) => {
    if (!isPaneDrag(e)) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    const from = e.dataTransfer.getData(ORCHESTRATOR_PANE_MIME) as OrchestratorPaneId;
    if (from !== target && layout[from]) onReorder(swapPanes(layout.order, from, target));
  };

  return (
    <div ref={scopeRef} className="flex min-h-0 flex-1">
      {PANES.filter((id) => layout[id]).map((id) => (
        <div
          key={id}
          {...vtKey(`team-pane-${id}`)}
          ref={(el) => {
            els.current[id] = el;
          }}
          style={{ order: shown.indexOf(id) * 2, flex: `${sizes[id]} 1 0` }}
          className={cn("relative flex min-h-0 min-w-0 flex-col bg-panel", over === id && "ring-2 ring-inset ring-primary/60")}
          // Captured: a chat takes files dropped on it.
          onDragOverCapture={(e) => {
            if (!isPaneDrag(e)) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            setOver(id);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((cur) => (cur === id ? null : cur));
          }}
          onDropCapture={(e) => onDrop(e, id)}
        >
          {panes[id]}
        </div>
      ))}
      {shown.slice(1).map((right, i) => {
        const left = shown[i];
        return (
          <OrchestratorPaneDivider
            key={`${left}-${right}`}
            order={i * 2 + 1}
            before={right}
            measure={() => ({
              left: els.current[left]?.offsetWidth ?? 0,
              right: els.current[right]?.offsetWidth ?? 0,
            })}
            onResize={(share) => setDragged(resizePanes(layout.sizes, left, right, share))}
            onEnd={(share) => {
              setDragged(null);
              onResize(resizePanes(layout.sizes, left, right, share));
            }}
          />
        );
      })}
    </div>
  );
}
