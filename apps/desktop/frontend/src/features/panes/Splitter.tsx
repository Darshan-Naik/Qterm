import { useEffect, useRef } from "react";
import { viewportRect } from "@/lib/viewportRect";
import { cn } from "@/lib/utils";
import { beginDragResize, endDragResize } from "@/lib/dragResize";

export function Splitter({
  direction,
  onDrag,
  onDragEnd,
}: {
  direction: "horizontal" | "vertical";
  onDrag: (deltaRatio: number) => void;
  onDragEnd?: () => void;
}) {
  const dragging = useRef(false);
  const start = useRef(0);
  const parentSize = useRef(1);
  const pendingDelta = useRef(0);
  const raf = useRef(0);

  useEffect(() => {
    return () => {
      if (raf.current) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
      }
      if (dragging.current) {
        dragging.current = false;
        endDragResize();
      }
    };
  }, []);

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragging.current = true;
    start.current = direction === "horizontal" ? e.clientX : e.clientY;
    const parent = viewportRect(e.currentTarget.parentElement as HTMLElement);
    parentSize.current = (direction === "horizontal" ? parent.width : parent.height) || 1;
    e.currentTarget.setPointerCapture(e.pointerId);
    beginDragResize(direction === "horizontal" ? "col-resize" : "row-resize");
  };

  const flush = () => {
    raf.current = 0;
    const d = pendingDelta.current;
    pendingDelta.current = 0;
    if (d !== 0) onDrag(d);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    e.preventDefault();
    const pos = direction === "horizontal" ? e.clientX : e.clientY;
    pendingDelta.current += (pos - start.current) / parentSize.current;
    start.current = pos;
    if (raf.current) return;
    raf.current = requestAnimationFrame(flush);
  };

  const onPointerUp = () => {
    if (!dragging.current) return;
    dragging.current = false;
    if (raf.current) {
      cancelAnimationFrame(raf.current);
      flush();
    }
    endDragResize();
    onDragEnd?.();
  };

  const horizontal = direction === "horizontal";

  return (
    <div
      role="separator"
      aria-orientation={horizontal ? "vertical" : "horizontal"}
      className={cn(
        "group relative z-10 shrink-0 touch-none bg-border transition-colors hover:bg-foreground/25 active:bg-foreground/35 before:absolute before:content-['']",
        horizontal
          ? "w-px cursor-col-resize self-stretch before:inset-y-0 before:-inset-x-1"
          : "h-px w-full cursor-row-resize before:inset-x-0 before:-inset-y-1"
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    />
  );
}
