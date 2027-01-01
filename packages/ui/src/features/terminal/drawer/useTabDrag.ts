import { useCallback, useEffect, useRef, useState, type DragEvent as ReactDragEvent } from "react";
import { dropEdgeFromPoint, tabDropPlace } from "@/lib/sessionDrag";
import { dropTerminalDrawerTab, moveTerminalDrawerTab } from "@/lib/terminalPanel";
import { viewportRect } from "@/lib/viewportRect";
import type { DropEdge } from "@/store/ui";

const TERMINAL_TAB_MIME = "application/x-qterm-terminal-tab";

/** Where the dragged tab would go: beside another one, or onto a group. */
type TabDrop =
  | { kind: "tab"; id: string; place: "before" | "after" }
  | { kind: "group"; paneId: string; edge: DropEdge; dragged: string };

export type TabDrag = { drop: TabDrop | null; onDragStart: (e: ReactDragEvent, id: string) => void };

function dropAt(target: Element | null, x: number, y: number, dragged: string): TabDrop | null {
  const group = target?.closest<HTMLElement>("[data-terminal-group]");
  const paneId = group?.dataset.terminalGroup;
  if (!group || !paneId) return null;
  const body = target?.closest<HTMLElement>("[data-terminal-body]");
  if (body) return { kind: "group", paneId, edge: dropEdgeFromPoint(viewportRect(body), x, y), dragged };
  // Past a strip's tabs is after the last of them.
  const tab =
    target?.closest<HTMLElement>("[data-terminal-tab]") ??
    [...group.querySelectorAll<HTMLElement>("[data-terminal-tab]")].pop();
  const id = tab?.dataset.terminalTab;
  return tab && id && id !== dragged ? { kind: "tab", id, place: tabDropPlace(viewportRect(tab), x) } : null;
}

/**
 * Dragging the bottom panel's tabs into another order, group or a group of their
 * own. Only the panel takes them: these terminals live in it. The move is made as
 * the drag ends, since WebKit doesn't always send the drop.
 */
export function useTabDrag(scope: string): TabDrag {
  const [drop, setDrop] = useState<TabDrop | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onDragStart = useCallback(
    (e: ReactDragEvent, dragged: string) => {
      stop.current?.();
      e.dataTransfer.setData(TERMINAL_TAB_MIME, dragged);
      e.dataTransfer.effectAllowed = "move";
      let to: TabDrop | null = null;
      const over = (ev: DragEvent) => {
        const next = dropAt(ev.target as Element | null, ev.clientX, ev.clientY, dragged);
        if (next) {
          ev.preventDefault();
          ev.stopPropagation();
          if (ev.dataTransfer) ev.dataTransfer.dropEffect = "move";
        }
        if (JSON.stringify(next) === JSON.stringify(to)) return;
        to = next;
        setDrop(next);
      };
      const dropped = (ev: DragEvent) => {
        if (to) ev.preventDefault();
      };
      const end = () => {
        if (to?.kind === "tab") moveTerminalDrawerTab(scope, dragged, to.id, to.place);
        else if (to) dropTerminalDrawerTab(scope, dragged, to.paneId, to.edge);
        stop.current?.();
      };
      document.addEventListener("dragover", over, true);
      document.addEventListener("drop", dropped, true);
      document.addEventListener("dragend", end, true);
      stop.current = () => {
        document.removeEventListener("dragover", over, true);
        document.removeEventListener("drop", dropped, true);
        document.removeEventListener("dragend", end, true);
        stop.current = null;
        setDrop(null);
      };
    },
    [scope]
  );

  return { drop, onDragStart };
}
