import { lazy, Suspense, useEffect, useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/utils";
import {
  dropSessionOnOpenWorkspace,
  isSessionDragActive,
  markSessionDropHandled,
  readDraggedSessionId,
  subscribeSessionDrag,
  trackSessionDragPoint,
} from "@/lib/sessionDrag";
import { EMPTY_WORKSPACE } from "@/lib/panelFocus";
import { useTabFocus } from "./useTabFocus";

const NewChatPanel = lazy(() => import("@/features/new-chat/NewChatPanel").then((m) => ({ default: m.NewChatPanel })));

/** What the workspace shows with no tab open: the New tab, and where a dragged session opens. */
export function OpenWorkspace() {
  const [dragging, setDragging] = useState(isSessionDragActive);
  const [over, setOver] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useTabFocus(EMPTY_WORKSPACE, rootRef);

  useEffect(
    () =>
      subscribeSessionDrag(() => {
        const active = isSessionDragActive();
        setDragging(active);
        if (!active) setOver(false);
      }),
    []
  );

  const onDragOver = (e: DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    trackSessionDragPoint(e.clientX, e.clientY);
    setOver(true);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const id = readDraggedSessionId(e);
    if (!id) return;
    markSessionDropHandled();
    void dropSessionOnOpenWorkspace(id);
  };

  return (
    <div ref={rootRef} className="relative h-full min-h-0 w-full bg-panel" data-drop-open-workspace="">
      <Suspense fallback={null}>
        <NewChatPanel />
      </Suspense>
      {dragging ? (
        <div
          className={cn(
            "absolute inset-0 z-30 flex items-center justify-center text-sm font-medium text-foreground transition-colors",
            over && "bg-primary/10"
          )}
          onDragOver={onDragOver}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          {over ? (
            <span className="rounded-md bg-background/85 px-2.5 py-1 shadow-sm">Drop session to open</span>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
