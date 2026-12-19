import { useRef } from "react";
import { cn } from "@/lib/utils";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { setProjectRailWidth, uiStore } from "@/store/ui";

/** Right edge of the project rail; saved once on release. */
export function ProjectRailResizeHandle() {
  const start = useRef<{ x: number; width: number } | null>(null);
  const raf = useRef(0);
  const pending = useRef(0);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    start.current = { x: e.clientX, width: uiStore.get().projectRailWidth };
    pending.current = start.current.width;
    e.currentTarget.setPointerCapture(e.pointerId);
    beginDragResize("col-resize");
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    e.preventDefault();
    const zoom = (uiStore.get().uiZoom || 100) / 100;
    pending.current = start.current.width + Math.round((e.clientX - start.current.x) / zoom);
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      setProjectRailWidth(pending.current);
    });
  };

  const endDrag = () => {
    if (!start.current) return;
    start.current = null;
    if (raf.current) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
    }
    endDragResize();
    setProjectRailWidth(pending.current, true);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize project switcher"
      className={cn(
        "absolute inset-y-0 right-0 z-20 w-1 cursor-col-resize touch-none bg-transparent titlebar-no-drag",
        "hover:bg-foreground/10 active:bg-foreground/15"
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    />
  );
}
