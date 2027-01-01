import { useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PortalZoom } from "@/lib/portalZoom";
import { cn } from "@/lib/utils";

const GAP = 12;
const EDGE = 8;

/**
 * What is being dragged, carried beside the pointer and inside the window:
 * right under it, the chip would cover the mark that shows where it lands.
 * `follow` reports the pointer without going through React.
 */
export function DragChip({
  follow,
  className,
  children,
}: {
  follow: (move: (x: number, y: number) => void) => () => void;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(
    () =>
      follow((x, y) => {
        const el = ref.current;
        if (!el) return;
        const left = Math.min(x + GAP, window.innerWidth - el.offsetWidth - EDGE);
        const top = y < window.innerHeight / 2 ? y + 18 : y - el.offsetHeight - 18;
        el.style.transform = `translate(${left}px, ${top}px)`;
      }),
    [follow]
  );
  return createPortal(
    <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-[90]">
      <PortalZoom
        className={cn(
          "flex h-7 w-max items-center gap-1.5 rounded-md border border-border bg-popover px-2 text-xs text-popover-foreground shadow-lg",
          className
        )}
      >
        {children}
      </PortalZoom>
    </div>,
    document.body
  );
}
