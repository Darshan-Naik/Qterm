import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { ExtensionMessageActions } from "@/features/extensions";
import type { ExtensionMessageAction } from "@/features/extensions/types";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { uiStore, useUI } from "@/store/ui";
import { ChatBackgroundTasks } from "./ChatBackgroundTasks";
import { ChatFindBar } from "./ChatFindBar";
import { ChatItemView } from "./ChatItemView";
import { ChatMinimap, userMessageElement, type ChatMinimapEntry } from "./ChatMinimap";
import { ChatStepGroup } from "./ChatStepGroup";
import { openChatDiff, openChatFile } from "./chatFileLinks";
import { noticeTone } from "./chatItemTone";
import {
  ChatTimelineContext,
  type ChatExtensionBlock,
  type ChatTimelineActions,
} from "./chatTimelineContext";
import { isPlanLikeItem } from "./planSteps";
import { buildTimeline, type Timeline } from "./timeline";
import { useChatFind } from "./useChatFind";
import { useChatFixes } from "./useChatFixes";
import type { ChatItem, ChatState } from "./types";

/** Keep the live tail mounted; grow upward on demand for long chats. */
const CHAT_MOUNT_TAIL = 80;
// How close to the bottom counts as following along.
const FOLLOW_THRESHOLD_PX = 56;
// Rows this close to the end are always laid out; older ones skip layout and
// paint while off screen.
const ALWAYS_LAID_OUT = 6;

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

function formatActivity(activity?: string): string {
  if (!activity) return "Working…";
  switch (activity) {
    case "thinking":
      return "Thinking…";
    case "editing":
      return "Editing files…";
    case "tool_use":
      return "Running a tool…";
    case "running":
      return "Running a command…";
    default: {
      const cleaned = activity.replaceAll("_", " ").trim();
      return cleaned ? `${cleaned.charAt(0).toUpperCase() + cleaned.slice(1)}…` : "Working…";
    }
  }
}

/** The conversation above the composer: grouped steps, cards, find, minimap and jump to latest. */
export function ChatTimeline({
  sessionId,
  paneId,
  state,
  loaded,
  readOnly,
  adapterId,
  hiddenItemId,
  messageActions,
  extensionBlocks,
  onPermission,
  onRecovery,
  onForm,
  onRunShell,
  onRewind,
  onFork,
}: {
  sessionId: string;
  paneId?: string;
  state: ChatState;
  loaded: boolean;
  readOnly: boolean;
  adapterId: string;
  /** An item shown elsewhere (the plan docked above the composer). */
  hiddenItemId?: string | null;
  messageActions: Array<ExtensionMessageAction & { extensionId: string }>;
  extensionBlocks: ChatExtensionBlock[];
  onPermission: (itemId: string, approved: boolean) => void;
  onRecovery: (itemId: string, action: string) => void;
  onForm: (itemId: string, approved: boolean) => void;
  onRunShell: (command: string) => void | Promise<void>;
  onRewind?: (item: ChatItem) => void;
  onFork?: (item: ChatItem) => void;
}) {
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const findOpen = useUI((s) => s.terminalFindOpen && s.focusedSessionId === sessionId);
  const onFix = useChatFixes(sessionId, paneId);
  const [mountTail, setMountTail] = useState(CHAT_MOUNT_TAIL);
  const [pinnedToBottom, setPinnedToBottom] = useState(true);
  const [workingSince, setWorkingSince] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<Timeline | null>(null);

  useEffect(() => {
    setMountTail(CHAT_MOUNT_TAIL);
    setPinnedToBottom(true);
    timelineRef.current = null;
  }, [sessionId]);

  // Find searches what is mounted, so the whole conversation is mounted while it's open.
  useEffect(() => {
    if (findOpen) setMountTail(Number.POSITIVE_INFINITY);
  }, [findOpen]);
  const find = useChatFind(scrollRef, findOpen);

  // Elapsed working time (1s tick only while working).
  useEffect(() => {
    if (!state.working) {
      setWorkingSince(null);
      return;
    }
    const started = Date.now();
    setWorkingSince(started);
    setNow(started);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [state.working, sessionId]);

  // A message just sent is followed to the bottom.
  const lastItem = state.items[state.items.length - 1];
  const lastUserId = lastItem?.kind === "user" ? lastItem.id : null;
  useEffect(() => {
    if (lastUserId) setPinnedToBottom(true);
  }, [lastUserId]);

  // Streaming tail length, so the pinned view follows tokens.
  const tailSig = `${state.items.length}:${lastItem?.id || ""}:${lastItem?.text?.length || 0}:${lastItem?.result?.length || 0}:${state.working ? 1 : 0}:${state.backgroundTasks?.length || 0}`;
  useEffect(() => {
    if (!pinnedToBottom || findOpen) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [tailSig, pinnedToBottom, findOpen]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setPinnedToBottom(el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_THRESHOLD_PX);
  }, []);

  const jumpToBottom = useCallback(() => {
    setPinnedToBottom(true);
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, []);

  const hiddenCount = Math.max(0, state.items.length - mountTail);
  const visibleItems = useMemo(() => {
    const sliced = hiddenCount > 0 ? state.items.slice(hiddenCount) : state.items;
    return hiddenItemId ? sliced.filter((i) => i.id !== hiddenItemId) : sliced;
  }, [state.items, hiddenCount, hiddenItemId]);

  // Rebuilt per update, reusing every entry that didn't change, so memoised
  // rows above a streaming reply skip rendering.
  const timeline = useMemo(() => {
    const next = buildTimeline(visibleItems, state.working, isPlanLikeItem, timelineRef.current);
    timelineRef.current = next;
    return next;
  }, [visibleItems, state.working]);
  const entries = timeline.entries;

  // A failed turn already shows as a card; the banner is for errors nothing else shows.
  const tailError = useMemo(() => {
    const tail = state.items.slice(-3);
    for (let i = tail.length - 1; i >= 0; i--) {
      const it = tail[i];
      if (it.kind === "error" || (it.kind === "notice" && noticeTone(it) === "error")) return it.id;
    }
    return null;
  }, [state.items]);
  const showStateError =
    !!state.error && !tailError && !state.items.slice(-3).some((i) => i.kind === "recovery");

  // The user's messages, for the minimap; the same array while they don't change.
  const minimapRef = useRef<ChatMinimapEntry[]>([]);
  const minimapEntries = useMemo(() => {
    const next: ChatMinimapEntry[] = [];
    for (const it of state.items) {
      if (it.kind === "user" && it.text?.trim()) next.push({ id: it.id, prompt: it.text.trim() });
    }
    const prev = minimapRef.current;
    if (prev.length === next.length && prev.every((e, i) => e.id === next[i].id && e.prompt === next[i].prompt)) {
      return prev;
    }
    minimapRef.current = next;
    return next;
  }, [state.items]);

  const jumpToMessage = useCallback(
    (id: string) => {
      const scroller = scrollRef.current;
      const el = scroller ? userMessageElement(scroller, id) : null;
      if (el) {
        setPinnedToBottom(false);
        el.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
      // Out of the mounted tail: mount from it, then jump once it's laid out.
      const at = state.items.findIndex((i) => i.id === id);
      if (at < 0) return;
      setMountTail(Math.max(mountTail, state.items.length - at + CHAT_MOUNT_TAIL / 2));
      setPendingJump(id);
    },
    [state.items, mountTail]
  );

  useEffect(() => {
    if (!pendingJump) return;
    const scroller = scrollRef.current;
    const el = scroller ? userMessageElement(scroller, pendingJump) : null;
    setPendingJump(null);
    if (el) {
      setPinnedToBottom(false);
      el.scrollIntoView({ block: "start" });
    }
  }, [pendingJump, entries]);

  const blocksKey = JSON.stringify(extensionBlocks);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableBlocks = useMemo(() => extensionBlocks, [blocksKey]);
  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  const onOpenDiff = useCallback((path: string) => openChatDiff(projectId, cwd, path), [projectId, cwd]);
  const branchBlocked =
    state.working || (state.approvals?.length ?? 0) > 0 || (state.queued?.length ?? 0) > 0
      ? "The agent is still working. Stop it first."
      : undefined;

  const actions = useMemo<ChatTimelineActions>(
    () => ({
      sessionId,
      cwd,
      projectId,
      disabled: readOnly,
      canRetry: !!state.canRetry && !state.working,
      retryItemId: tailError ?? undefined,
      onFix: readOnly ? undefined : onFix,
      onRunShell: readOnly ? undefined : onRunShell,
      onOpenFile,
      onOpenDiff,
      onRewind: readOnly ? undefined : onRewind,
      onFork,
      branchBlocked,
      extensionBlocks: stableBlocks,
    }),
    [
      sessionId,
      cwd,
      projectId,
      readOnly,
      state.canRetry,
      state.working,
      tailError,
      onFix,
      onRunShell,
      onOpenFile,
      onOpenDiff,
      onRewind,
      onFork,
      branchBlocked,
      stableBlocks,
    ]
  );

  const closeFind = useCallback(() => uiStore.set({ terminalFindOpen: false }), []);
  const backgroundTasks = state.backgroundTasks || [];

  return (
    <ChatTimelineContext.Provider value={actions}>
      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} onScroll={handleScroll} className="relative h-full overflow-y-auto">
          {!loaded && state.items.length === 0 ? (
            <div className="flex h-full items-center justify-center px-6 py-10">
              <span className="text-[12.5px] text-muted-foreground/70">Loading…</span>
            </div>
          ) : state.items.length === 0 && !state.error ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 px-6 py-10 text-center">
              {adapterId ? (
                <div className="flex items-center gap-1.5 rounded-full border border-border/60 bg-card/60 px-2.5 py-1 text-[11.5px] text-muted-foreground">
                  <AgentIcon agent={adapterId} className="size-3.5" />
                  <span>{agentLabel(adapterId)}</span>
                </div>
              ) : null}
              <p className="text-[14px] font-medium text-foreground/90">What should the agent work on?</p>
              {cwd ? (
                <p className="max-w-md truncate text-[12.5px] text-muted-foreground">
                  It works in <span className="font-mono text-[12px] text-foreground/80">{cwd}</span>
                </p>
              ) : null}
            </div>
          ) : (
            <div className="mx-auto w-full max-w-5xl space-y-2.5 px-8 py-6">
              {hiddenCount > 0 ? (
                <button
                  type="button"
                  className="w-full rounded-lg border border-border/60 px-3 py-1.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                  onClick={() => setMountTail((n) => n + CHAT_MOUNT_TAIL)}
                >
                  Show {Math.min(CHAT_MOUNT_TAIL, hiddenCount)} earlier
                  {hiddenCount > CHAT_MOUNT_TAIL ? ` (${hiddenCount} hidden)` : ""}
                </button>
              ) : null}

              {entries.map((entry, i) => {
                // Older rows cost no layout or paint off screen. The edge moves
                // out by the side padding so the hover actions in the margin aren't clipped.
                const lazy =
                  i < entries.length - ALWAYS_LAID_OUT
                    ? "-mx-8 px-8 [contain-intrinsic-size:auto_80px] [content-visibility:auto]"
                    : undefined;
                if (entry.kind === "steps") {
                  return (
                    <div key={entry.key} className={lazy}>
                      <ChatStepGroup items={entry.items} live={entry.live} sub={entry.sub} />
                    </div>
                  );
                }
                const item = entry.item;
                return (
                  <div key={entry.key} className={lazy}>
                    <ChatItemView
                      item={item}
                      onPermission={onPermission}
                      onRecovery={onRecovery}
                      onForm={onForm}
                    />
                    {!readOnly && (item.kind === "user" || item.kind === "assistant") ? (
                      <ExtensionMessageActions
                        actions={messageActions}
                        role={item.kind === "user" ? "user" : "assistant"}
                      />
                    ) : null}
                  </div>
                );
              })}

              <ChatBackgroundTasks tasks={backgroundTasks} />

              {state.working ? (
                <div className="mt-2 flex items-center gap-2 text-[12.5px] text-muted-foreground">
                  <span className="relative flex size-2.5 shrink-0 items-center justify-center">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-primary/50" />
                    <span className="relative inline-flex size-2 rounded-full bg-primary" />
                  </span>
                  <span className="min-w-0 truncate text-foreground/85">{formatActivity(state.activity)}</span>
                  {workingSince && now - workingSince >= 1000 ? (
                    <span className="shrink-0 tabular-nums text-muted-foreground/80">
                      {formatElapsed(now - workingSince)}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {showStateError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] break-words text-destructive">
                  {state.error}
                </div>
              ) : null}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {findOpen ? (
          <ChatFindBar
            query={find.query}
            current={find.current}
            count={find.count}
            onQuery={find.search}
            onStep={find.step}
            onClose={closeFind}
          />
        ) : null}
        <ChatMinimap entries={minimapEntries} scrollRef={scrollRef} onJump={jumpToMessage} />

        {!pinnedToBottom && state.items.length > 0 ? (
          <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center">
            <button
              type="button"
              onClick={jumpToBottom}
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-border/70 bg-popover/95 px-3 py-1 text-[11.5px] font-medium text-foreground shadow-md backdrop-blur transition-colors hover:bg-accent"
            >
              <ArrowDown className="size-3.5" />
              <span>Jump to latest</span>
            </button>
          </div>
        ) : null}
      </div>
    </ChatTimelineContext.Provider>
  );
}
