import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { useDragResize } from "@/hooks/useDragResize";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { GitGraphList } from "./GitGraphList";
import { GRAPH_MAX_HEIGHT, GRAPH_MIN_HEIGHT, graphOpen, readGraphHeight, saveGraphHeight } from "./graphPrefs";

/** The commits, at the foot of the git panel. As tall as it is dragged, up to half the window. */
export function GraphSection({
  projectId,
  path,
  refreshKey,
}: {
  projectId: string;
  path: string;
  refreshKey: string;
}) {
  const open = graphOpen.useValue();
  const [height, setHeight] = useState(readGraphHeight);
  const most = () => Math.min(GRAPH_MAX_HEIGHT, Math.floor(window.innerHeight / 2));
  const { onPointerDown } = useDragResize({
    axis: "y",
    direction: -1,
    min: GRAPH_MIN_HEIGHT,
    max: most,
    getValue: () => Math.min(height, most()),
    onChange: setHeight,
    onEnd: saveGraphHeight,
  });
  return (
    <div className="relative shrink-0 border-t border-sidebar-border/80 bg-sidebar" data-vt-cover="git-graph">
      {open ? (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize graph"
          onPointerDown={onPointerDown}
          className="absolute inset-x-0 -top-0.5 z-20 h-1 cursor-row-resize touch-none transition-colors hover:bg-foreground/15 active:bg-primary/40"
        />
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        onClick={graphOpen.toggle}
        className="flex w-full items-center gap-0.5 px-2 py-1.5 text-meta text-muted-foreground transition-colors hover:text-foreground focus-ring-inset"
      >
        <ChevronRight className={cn("size-3", CHEVRON_TURN, open && "rotate-90")} />
        Graph
      </button>
      <Reveal open={open}>
        <div className="flex flex-col" style={{ height, maxHeight: "50vh" }}>
          {/* Another repository starts at its newest commit. */}
          <GitGraphList key={path} projectId={projectId} path={path} refreshKey={refreshKey} />
        </div>
      </Reveal>
    </div>
  );
}
