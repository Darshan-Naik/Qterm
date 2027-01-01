import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { follow, quick } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { computeHighlightRect, type HighlightRect } from "./menuHighlight";

/**
 * Sliding spring highlight pill rendered as the first sibling inside a menu popup.
 * Tracks whichever Radix item carries `data-highlighted` and glides smoothly behind
 * the items in normal DOM order (so text & icons stay naturally above it).
 */
export function MenuHighlightOverlay() {
  const ref = useRef<HTMLDivElement>(null);
  const [rect, setRect] = useState<HighlightRect | null>(null);

  useEffect(() => {
    const overlay = ref.current;
    if (!overlay) return;
    const container = overlay.parentElement;
    if (!container) return;

    const sync = () => {
      const highlighted = container.querySelector<HTMLElement>("[data-highlighted]");
      if (!highlighted) {
        setRect(null);
        return;
      }
      const cRect = container.getBoundingClientRect();
      const iRect = highlighted.getBoundingClientRect();
      const destructive =
        highlighted.hasAttribute("data-destructive") || highlighted.classList.contains("text-destructive");
      setRect(
        computeHighlightRect(
          {
            rect: cRect,
            offsetWidth: container.offsetWidth,
            offsetHeight: container.offsetHeight,
            clientTop: container.clientTop,
            clientLeft: container.clientLeft,
            scrollTop: container.scrollTop,
            scrollLeft: container.scrollLeft,
          },
          iRect,
          destructive,
        ),
      );
    };

    sync();
    const observer = new MutationObserver(sync);
    observer.observe(container, {
      attributes: true,
      attributeFilter: ["data-highlighted"],
      subtree: true,
      childList: true,
    });
    const resized = new ResizeObserver(sync);
    resized.observe(container);
    container.addEventListener("scroll", sync, { capture: true, passive: true });
    return () => {
      observer.disconnect();
      resized.disconnect();
      container.removeEventListener("scroll", sync, { capture: true });
    };
  }, []);

  return (
    <motion.div
      ref={ref}
      aria-hidden
      initial={false}
      animate={
        rect
          ? {
              x: rect.left,
              y: rect.top,
              width: rect.width,
              height: rect.height,
              opacity: 1,
            }
          : { opacity: 0 }
      }
      transition={{
        ...follow,
        opacity: quick,
      }}
      className={cn(
        "pointer-events-none absolute left-0 top-0 rounded-md",
        rect?.destructive ? "bg-destructive/12" : "bg-accent"
      )}
    />
  );
}
