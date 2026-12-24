import { useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { PortalZoom } from "@/lib/portalZoom";
import { useBars } from "./barContext";
import { followBarDrag, useDraggedBarItem } from "./barDrag";

const GAP = 12;
const EDGE = 8;

/**
 * The dragged item, carried beside the pointer and inside the window: right
 * under it, the chip would cover the mark that shows where the item lands.
 */
export function BarDragChip() {
  const { items } = useBars();
  const id = useDraggedBarItem();
  const item = id ? items.get(id) : undefined;
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!item) return;
    return followBarDrag((x, y) => {
      const el = ref.current;
      if (!el) return;
      const left = Math.min(x + GAP, window.innerWidth - el.offsetWidth - EDGE);
      const top = y < window.innerHeight / 2 ? y + 18 : y - el.offsetHeight - 18;
      el.style.transform = `translate(${left}px, ${top}px)`;
    });
  }, [item]);

  if (!item) return null;
  return createPortal(
    <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-[90]">
      <PortalZoom className="flex h-7 w-max items-center gap-1.5 rounded-md border border-border bg-popover px-2 text-[11.5px] text-popover-foreground shadow-lg">
        {item.icon}
        {item.title}
      </PortalZoom>
    </div>,
    document.body
  );
}
