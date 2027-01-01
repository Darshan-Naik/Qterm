import { lazy, Suspense, useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { useAnimate } from "motion/react";
import { SetFocusedSession } from "../../../wailsjs/go/main/App";
import { quick } from "@/lib/motion";
import { viewportRect } from "@/lib/viewportRect";
import { inTransition } from "@/lib/viewTransition";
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
import { CrashNote } from "@/components/CrashNote";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { TerminalView } from "@/features/terminal";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";
import { uiStore, useUI } from "@/store/ui";
import { DropIndicator } from "./DropIndicator";
import { PaneChrome } from "./PaneChrome";
import { PanelTabBody } from "./PanelTabBody";
import { useKeptTabs } from "./useKeptTabs";
import { useTabFocus } from "./useTabFocus";
import { WorkspaceTabBody } from "./WorkspaceTabBody";

// The New tab's box loads the first time it is opened.
const NewChatPanel = lazy(() =>
  import("@/features/new-chat/NewChatPanel").then((m) => ({ default: m.NewChatPanel }))
);
export function PaneLeaf({
  paneId,
  sessionId,
  tabs,
  undocked = false,
  bare = undocked,
}: {
  paneId: string;
  sessionId: string;
  tabs?: string[];
  undocked?: boolean;
  /** Without its strip of tabs: the title bar says what it shows. */
  bare?: boolean;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [bodyScope, animateBody] = useAnimate<HTMLDivElement>();
  const prevKeyRef = useRef<string | null>(null);
  const [edge, setEdge] = useState<DropEdge | null>(null);
  const [dragArmed, setDragArmed] = useState(false);
  const chatView = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.view === "chat");
  const workspaceTab = parseWorkspaceTab(sessionId);
  const keptTabs = useKeptTabs(tabs ?? [], sessionId);
  useTabFocus(sessionId, bodyScope);

  // Subtle fade-lift on tab or view switch without unmounting warm terminals.
  useEffect(() => {
    const key = `${sessionId}:${chatView ? "chat" : "cli"}`;
    const prev = prevKeyRef.current;
    prevKeyRef.current = key;
    if (!prev || prev === key || !bodyScope.current) return;
    if (document.documentElement.dataset.motion === "off" || inTransition()) return;
    animateBody(
      bodyScope.current,
      { opacity: [0.35, 1], y: [4, 0] },
      quick
    );
  }, [sessionId, chatView, animateBody, bodyScope]);

  const clear = useCallback(() => setEdge(null), []);

  const focusThisTab = () => {
    const cur = uiStore.get();
    if (cur.focusedPaneId === paneId && cur.focusedSessionId === sessionId) return;
    uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
    void SetFocusedSession(sessionId);
  };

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
    if ((e.target as Element | null)?.closest("[data-tab-strip]")) {
      clear();
      return;
    }
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    trackSessionDragPoint(e.clientX, e.clientY);
    const el = rootRef.current;
    if (!el) return;
    setEdge(dropEdgeFromPoint(viewportRect(el), e.clientX, e.clientY));
  };

  const onDrop = (e: DragEvent) => {
    if (undocked) return;
    if ((e.target as Element | null)?.closest("[data-tab-strip]")) {
      clear();
      return;
    }
    if (!isSessionDrag(e) && !getActiveSessionDragId()) return;
    e.preventDefault();
    e.stopPropagation();
    const id = readDraggedSessionId(e);
    const el = rootRef.current;
    const nextEdge = el
      ? dropEdgeFromPoint(viewportRect(el), e.clientX, e.clientY)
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
      {!bare ? (
        <PaneChrome paneId={paneId} sessionId={sessionId} tabs={tabs || [sessionId]} />
      ) : null}
      <div ref={bodyScope} data-pane-body="" className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Not display:none, which would measure every row of theirs as empty and lose the scroll. */}
        {keptTabs.map((id) => (
          <div
            key={id}
            className={cn("absolute inset-0", id !== sessionId && "invisible")}
            onMouseDown={focusThisTab}
          >
            <ErrorBoundary
              name="A tab"
              resetKey={id}
              fallback={(error, retry) => <CrashNote title="This tab couldn't be shown" error={error} onRetry={retry} />}
            >
              <PanelTabBody paneId={paneId} tabId={id} shown={id === sessionId} undocked={undocked} />
            </ErrorBoundary>
          </div>
        ))}
        {keptTabs.includes(sessionId) ? null : (
          <ErrorBoundary
            name="A tab"
            resetKey={sessionId}
            fallback={(error, retry) => <CrashNote title="This tab couldn't be shown" error={error} onRetry={retry} />}
          >
            {isNewChatTab(sessionId) ? (
              <Suspense fallback={<div className="size-full bg-panel" />}>
                <NewChatPanel paneId={paneId} />
              </Suspense>
            ) : workspaceTab ? (
              // A click anywhere in it focuses the tab, so ⌘W and the scope follow it.
              <div className="size-full" onMouseDown={focusThisTab}>
                <WorkspaceTabBody tab={workspaceTab} paneId={paneId} />
              </div>
            ) : chatView ? (
              <ChatPanel sessionId={sessionId} paneId={paneId} />
            ) : (
              <TerminalView sessionId={sessionId} paneId={paneId} />
            )}
          </ErrorBoundary>
        )}
        {edge ? (
          <DropIndicator edge={edge} dragged={getActiveSessionDragId() ?? ""} target={sessionId} />
        ) : null}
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
