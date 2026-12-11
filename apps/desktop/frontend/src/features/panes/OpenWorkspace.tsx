import { useEffect, useState, type DragEvent } from "react";
import { cn } from "@/lib/utils";
import {
  dropSessionOnOpenWorkspace,
  getActiveSessionDragId,
  isSessionDrag,
  isSessionDragActive,
  markSessionDropHandled,
  readDraggedSessionId,
  subscribeSessionDrag,
  trackSessionDragPoint,
} from "@/lib/sessionDrag";

/**
 * Empty main pane when nothing is open. No get-started / open-terminal home screen.
 * Sessions and projects live in the left sidebar.
 */
export function OpenWorkspace() {
  const [over, setOver] = useState(false);

  useEffect(
    () =>
      subscribeSessionDrag(() => {
        if (!isSessionDragActive()) setOver(false);
      }),
    []
  );

  const onDragOver = (e: DragEvent) => {
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    trackSessionDragPoint(e.clientX, e.clientY);
    setOver(true);
  };

  const onDrop = (e: DragEvent) => {
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(false);
    const id = readDraggedSessionId(e);
    if (id) {
      markSessionDropHandled();
      void dropSessionOnOpenWorkspace(id);
    }
  };

  return (
    <div
      className={cn(
        "relative flex h-full min-h-0 w-full flex-1 flex-col transition-colors",
        over ? "bg-primary/10" : "bg-background"
      )}
      onDragOver={onDragOver}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      data-drop-open-workspace=""
    >
      {over ? (
        <div className="flex flex-1 items-center justify-center text-[13px] text-foreground">
          Drop to open
        </div>
      ) : null}
    </div>
  );
}
