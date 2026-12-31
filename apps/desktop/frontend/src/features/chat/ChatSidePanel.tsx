import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApprovalKeysContext, useApprovalKeys } from "@/features/approvals";
import { ChatOrb } from "@/features/orb";
import { useDragResize } from "@/hooks/useDragResize";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ChatApprovalBanner } from "./ChatApprovalBanner";
import { ChatComposer, type ChatComposerHandle } from "./ChatComposer";
import { ChatItemView } from "./ChatItemView";
import { ChatStepGroup } from "./ChatStepGroup";
import { openChatDiff, openChatFile } from "./chatFileLinks";
import { ChatTimelineContext, type ChatTimelineActions } from "./chatTimelineContext";
import { isPlanLikeItem } from "./planSteps";
import { buildTimeline, type Timeline } from "./timeline";
import type { ChatApproval, ChatApprovalResponse, ChatState } from "./types";
import { useWaitingCalls } from "./useWaitingCalls";

const WIDTH_KEY = "qterm.chatSidePaneWidth";
const DEFAULT_WIDTH = 380;
const MIN_WIDTH = 280;
const MAX_WIDTH = 760;

function readSavedWidth(): number {
  return readDeviceNumber(WIDTH_KEY, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH);
}

const NO_APPROVALS: ChatApproval[] = [];

/**
 * Ephemeral side conversation beside the main timeline: answers quick
 * questions from a copy of the conversation without interrupting or adding to
 * it, asks before changing anything, and is discarded when closed.
 */
export function ChatSidePanel({
  open,
  sessionId,
  state,
  approvals = NO_APPROVALS,
  readOnly = false,
  onClose,
  onSend,
  onInterrupt,
  onRespondApproval,
}: {
  open: boolean;
  sessionId: string;
  state: ChatState;
  approvals?: ChatApproval[];
  readOnly?: boolean;
  onClose: () => void;
  onSend: (text: string) => Promise<void> | void;
  onInterrupt?: () => void;
  onRespondApproval?: (approvalId: string, resp: ChatApprovalResponse) => Promise<void> | void;
}) {
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const adapterId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.adapterId || "");
  const [width, setWidth] = useState(readSavedWidth);
  const scrollRef = useRef<HTMLDivElement>(null);
  const followRef = useRef(true);
  const composerRef = useRef<ChatComposerHandle>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxEmpty, setBoxEmpty] = useState(false);
  const { keys: approvalKeys, onKeyDownCapture: onBoxKey } = useApprovalKeys({
    boxRef,
    boxEmpty,
    focusBox: () => composerRef.current?.focus(),
  });
  const timelineRef = useRef<Timeline | null>(null);

  useEffect(() => {
    timelineRef.current = null;
    followRef.current = true;
  }, [sessionId]);

  const timeline = useMemo(() => {
    const next = buildTimeline(state.items, isPlanLikeItem, timelineRef.current);
    timelineRef.current = next;
    return next;
  }, [state.items]);

  const lastItem = state.items[state.items.length - 1];
  const scrollSig = `${state.items.length}:${lastItem?.id || ""}:${lastItem?.text?.length || 0}:${approvals.length}:${state.working ? 1 : 0}:${state.error || ""}`;
  useEffect(() => {
    if (!open || !followRef.current) return;
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [open, scrollSig]);

  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  const onOpenDiff = useCallback((path: string) => openChatDiff(projectId, cwd, path), [projectId, cwd]);

  // Items inside the side chat are read-only (no rewind, fork, fix or shell run),
  // while file and diff links still open in the workspace.
  const waitingCalls = useWaitingCalls(approvals, state.items);
  const actions = useMemo<ChatTimelineActions>(
    () => ({
      sessionId,
      cwd,
      projectId,
      disabled: true,
      canRetry: false,
      onOpenFile,
      onOpenDiff,
      waitingCalls,
      extensionBlocks: [],
    }),
    [sessionId, cwd, projectId, onOpenFile, onOpenDiff, waitingCalls]
  );

  const widthRef = useRef(width);
  widthRef.current = width;
  const { onPointerDown: onResizeStart, resizing } = useDragResize({
    axis: "x",
    direction: -1,
    min: MIN_WIDTH,
    max: MAX_WIDTH,
    getValue: () => widthRef.current,
    onChange: setWidth,
    onEnd: (latest) => writeDevice(WIDTH_KEY, String(latest)),
  });

  if (!open) return null;

  return (
    <aside
      data-chat="side-panel"
      className="relative flex h-full shrink-0 flex-col border-l border-border/60 bg-panel"
      style={{ width, maxWidth: "70%" }}
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize side chat"
        onPointerDown={onResizeStart}
        className={cn(
          "absolute left-0 top-0 z-10 h-full w-1 cursor-col-resize transition-colors",
          "hover:bg-primary/40",
          resizing && "bg-primary/60"
        )}
      />

      <div className="flex items-start gap-2 border-b border-border/60 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-foreground">Side chat</p>
          <p className="truncate text-xs text-muted-foreground">
            Doesn’t affect the main conversation
          </p>
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-6 shrink-0 text-muted-foreground"
          onClick={onClose}
          title="Close and discard the side chat"
          aria-label="Close side chat"
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <ChatTimelineContext.Provider value={actions}>
        <div
          ref={scrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            followRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
          }}
          className="flex min-h-0 flex-1 select-text flex-col gap-2 overflow-y-auto px-4 py-3"
        >
          {state.items.length === 0 && !state.error && !state.working ? (
            <p className="text-sm leading-relaxed text-muted-foreground">
              Ask about the conversation so far. The agent answers from a copy of it, without
              interrupting its work, and asks before changing anything.
            </p>
          ) : null}

          {timeline.entries.map((entry, idx) => {
            const lazy =
              idx < timeline.entries.length - 8
                ? "[contain-intrinsic-size:auto_80px] [content-visibility:auto]"
                : undefined;
            if (entry.kind === "steps") {
              return (
                <div key={entry.key} className={lazy}>
                  <ChatStepGroup items={entry.items} sub={entry.sub} />
                </div>
              );
            }
            return (
              <div key={entry.key} className={lazy}>
                <ChatItemView item={entry.item} disabled />
              </div>
            );
          })}

          <ApprovalKeysContext.Provider value={approvalKeys}>
            {approvals.map((approval) => (
              <ChatApprovalBanner
                key={approval.id}
                approval={approval}
                sessionId={sessionId}
                disabled={readOnly}
                onRespond={(resp) => onRespondApproval?.(approval.id, resp)}
              />
            ))}
          </ApprovalKeysContext.Provider>

          {state.working && approvals.length === 0 ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <ChatOrb size={16} />
              <span>Thinking…</span>
            </div>
          ) : null}

          {state.error ? (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-2.5 py-2 text-xs break-words text-destructive">
              {state.error}
            </div>
          ) : null}
        </div>
      </ChatTimelineContext.Provider>

      <div ref={boxRef} onKeyDownCapture={onBoxKey} className="px-3 pb-3 pt-1">
        <ChatComposer
          composerRef={composerRef}
          compact
          autoFocus
          sessionKey={`side:${sessionId}`}
          projectId={projectId || undefined}
          adapterId={adapterId}
          working={state.working}
          activity={state.activity}
          placeholder="Ask a side question…"
          onEmptyChange={setBoxEmpty}
          onSend={(text) => {
            followRef.current = true;
            return onSend(text);
          }}
          onInterrupt={onInterrupt}
        />
      </div>
    </aside>
  );
}
