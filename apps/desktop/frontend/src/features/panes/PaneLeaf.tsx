import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { motion, useAnimate } from "motion/react";
import { MOTION_EASE, MOTION_SPRING_PILL } from "@/lib/motion";
import { cn } from "@/lib/utils";
import {
  dropEdgeFromPoint,
  dropSessionOnPane,
  getActiveSessionDragId,
  isSessionDrag,
  markSessionDropHandled,
  readDraggedSessionId,
  subscribeSessionDrag,
  trackSessionDragPoint,
  type DropEdge,
} from "@/lib/sessionDrag";
import { TerminalView } from "@/features/terminal";
import { ChatPanel } from "@/features/chat";
import { useUI } from "@/store/ui";
import { PaneChrome } from "./PaneChrome";

export function PaneLeaf({
  paneId,
  sessionId,
  tabs,
  undocked = false,
}: {
  paneId: string;
  sessionId: string;
  tabs?: string[];
  undocked?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [bodyScope, animateBody] = useAnimate<HTMLDivElement>();
  const prevKeyRef = useRef<string | null>(null);
  const [edge, setEdge] = useState<DropEdge | null>(null);
  const [dragArmed, setDragArmed] = useState(false);
  const sessions = useUI((s) => s.sessions);
  const chatView = sessions.find((x) => x.id === sessionId)?.view === "chat";

  // Subtle fade-lift on tab or view switch without unmounting warm terminals.
  useEffect(() => {
    const key = `${sessionId}:${chatView ? "chat" : "cli"}`;
    const prev = prevKeyRef.current;
    prevKeyRef.current = key;
    if (!prev || prev === key || !bodyScope.current) return;
    if (document.documentElement.dataset.motion === "off") return;
    animateBody(
      bodyScope.current,
      { opacity: [0.35, 1], y: [4, 0] },
      { duration: 0.17, ease: MOTION_EASE }
    );
  }, [sessionId, chatView, animateBody, bodyScope]);

  const clear = useCallback(() => setEdge(null), []);

  useEffect(
    () =>
      subscribeSessionDrag(() => {
        const armed = !!getActiveSessionDragId();
        setDragArmed(armed);
        if (!armed) clear();
      }),
    [clear]
  );

  const onDragOver = (e: DragEvent) => {
    if (undocked) return;
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    trackSessionDragPoint(e.clientX, e.clientY);
    const el = rootRef.current;
    if (!el) return;
    setEdge(dropEdgeFromPoint(el.getBoundingClientRect(), e.clientX, e.clientY));
  };

  const onDrop = (e: DragEvent) => {
    if (undocked) return;
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.stopPropagation();
    const id = readDraggedSessionId(e);
    const el = rootRef.current;
    const nextEdge = el
      ? dropEdgeFromPoint(el.getBoundingClientRect(), e.clientX, e.clientY)
      : edge || "center";
    clear();
    if (!id) return;
    markSessionDropHandled();
    void dropSessionOnPane(id, paneId, nextEdge);
  };

  return (
    <div
      ref={rootRef}
      data-pane-id={paneId}
      className={cn(
        "group/pane relative flex h-full w-full min-h-0 min-w-0 flex-col overflow-hidden bg-background"
      )}
      onDragOverCapture={onDragOver}
      onDropCapture={onDrop}
    >
      {!undocked ? (
        <PaneChrome paneId={paneId} sessionId={sessionId} tabs={tabs || [sessionId]} />
      ) : null}
      <div ref={bodyScope} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {chatView ? (
          <ChatPanel sessionId={sessionId} paneId={paneId} />
        ) : (
          <TerminalView sessionId={sessionId} paneId={paneId} />
        )}
        {edge ? <DropIndicator edge={edge} /> : null}
        {dragArmed && !undocked ? (
          <div
            data-session-drag-overlay=""
            className="absolute inset-0 z-30"
            onDragOver={onDragOver}
            onDrop={onDrop}
            onDragLeave={(e) => {
              if (e.currentTarget.contains(e.relatedTarget as Node)) return;
              clear();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function DropIndicator({ edge }: { edge: DropEdge }) {
  return (
    <div className="pointer-events-none absolute inset-0 z-20">
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ ...MOTION_SPRING_PILL, opacity: { duration: 0.12 } }}
        className={cn(
          "absolute bg-primary/25 ring-1 ring-inset ring-primary/50",
          edge === "center" && "inset-1 rounded-md",
          edge === "left" && "inset-y-1 left-1 w-1/2 rounded-md",
          edge === "right" && "inset-y-1 right-1 w-1/2 rounded-md",
          edge === "top" && "inset-x-1 top-1 h-1/2 rounded-md",
          edge === "bottom" && "inset-x-1 bottom-1 h-1/2 rounded-md"
        )}
      />
    </div>
  );
}
