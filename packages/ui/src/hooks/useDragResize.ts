import { useCallback, useEffect, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { UI_ZOOM_DEFAULT } from "@/store/defaults";
import { shownZoom, uiStore } from "@/store/ui";

export interface DragResizeOptions {
  axis: "x" | "y";
  /** 1 means dragging right/down increases value; -1 means dragging left/up increases value. */
  direction?: 1 | -1;
  min: number | (() => number);
  max: number | (() => number);
  getValue: () => number;
  onChange: (value: number) => void;
  onEnd?: (value: number) => void;
  cursor?: "col-resize" | "row-resize";
}

/**
 * Shared rAF-throttled drag-resize hook with UI zoom scaling, pointercancel
 * handling, and guaranteed unmount cleanup.
 */
export function useDragResize(options: DragResizeOptions) {
  const [resizing, setResizing] = useState(false);
  const optsRef = useRef(options);
  optsRef.current = options;
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const onPointerDown = useCallback((e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    cleanupRef.current?.();

    const opts = optsRef.current;
    const zoom = shownZoom(uiStore.get().uiZoom || UI_ZOOM_DEFAULT) / UI_ZOOM_DEFAULT;
    const dir = opts.direction ?? 1;
    const startPos = (opts.axis === "x" ? e.clientX : e.clientY) / zoom;
    const startVal = opts.getValue();
    const minVal = typeof opts.min === "function" ? opts.min() : opts.min;
    const maxVal = typeof opts.max === "function" ? opts.max() : opts.max;
    const cursor = opts.cursor ?? (opts.axis === "x" ? "col-resize" : "row-resize");

    let latest = startVal;
    let rafId = 0;
    let active = true;

    setResizing(true);
    beginDragResize(cursor);

    const onMove = (ev: PointerEvent) => {
      if (!active) return;
      const pos = (opts.axis === "x" ? ev.clientX : ev.clientY) / zoom;
      const delta = (pos - startPos) * dir;
      latest = Math.min(maxVal, Math.max(minVal, Math.round(startVal + delta)));
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafId = 0;
          if (!active) return;
          optsRef.current.onChange(latest);
        });
      }
    };

    const finish = (commit: boolean) => {
      if (!active) return;
      active = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      cleanupRef.current = null;
      endDragResize();
      setResizing(false);
      if (commit) {
        optsRef.current.onChange(latest);
        optsRef.current.onEnd?.(latest);
      }
    };

    const onUp = () => finish(true);
    cleanupRef.current = () => finish(false);

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  return { onPointerDown, resizing };
}
