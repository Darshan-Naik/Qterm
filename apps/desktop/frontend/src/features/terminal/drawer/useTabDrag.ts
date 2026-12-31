import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent } from "react";
import { tabDropPlace } from "@/lib/sessionDrag";
import { moveTerminalDrawerTab } from "@/lib/terminalPanel";
import { viewportRect } from "@/lib/viewportRect";

const TERMINAL_TAB_MIME = "application/x-qterm-terminal-tab";

export type TabDropMark = { id: string; place: "before" | "after" };

/**
 * Dragging the bottom panel's tabs into another order. Only their own strip
 * takes them: these terminals live in the panel. The move is made as the drag
 * ends, since WebKit doesn't always send the drop.
 */
export function useTabDrag(scope: string) {
  const [mark, setMark] = useState<TabDropMark | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onDragStart = useCallback(
    (e: ReactDragEvent, dragged: string) => {
      stop.current?.();
      e.dataTransfer.setData(TERMINAL_TAB_MIME, dragged);
      e.dataTransfer.effectAllowed = "move";
      let to: TabDropMark | null = null;
      const point = (next: TabDropMark | null) => {
        if (next?.id === to?.id && next?.place === to?.place) return;
        to = next;
        setMark(next);
      };
      const over = (ev: DragEvent) => {
        const tab = (ev.target as Element | null)?.closest?.<HTMLElement>("[data-terminal-tab]");
        const id = tab?.dataset.terminalTab;
        if (!tab || !id || id === dragged) return point(null);
        ev.preventDefault();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
        point({ id, place: tabDropPlace(viewportRect(tab), ev.clientX) });
      };
      const drop = (ev: DragEvent) => {
        if (to) ev.preventDefault();
      };
      const end = () => {
        if (to) moveTerminalDrawerTab(scope, dragged, to.id, to.place);
        stop.current?.();
      };
      document.addEventListener("dragover", over, true);
      document.addEventListener("drop", drop, true);
      document.addEventListener("dragend", end, true);
      stop.current = () => {
        document.removeEventListener("dragover", over, true);
        document.removeEventListener("drop", drop, true);
        document.removeEventListener("dragend", end, true);
        stop.current = null;
        setMark(null);
      };
    },
    [scope]
  );

  return { mark, onDragStart };
}
