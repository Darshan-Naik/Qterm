import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { defaultRangeExtractor, useVirtualizer, type Range } from "@tanstack/react-virtual";
import { ChatStopTask } from "../../../wailsjs/go/main/App";
import { BotNewLine } from "@/features/bots/BotNewLine";
import { BotUnreadJumpPill } from "@/features/bots/BotUnreadJumpPill";
import { useBotReading } from "@/features/bots/useBotReading";
import { ChatOrb } from "@/features/orb";
import { readablePrompt } from "@/features/prompt/readable";
import { openReview } from "@/features/review/openReview";
import { GLIDE_PX, glideToTop } from "@/lib/glideScroll";
import { readMotionLevel } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { ChatBackgroundTasks } from "./ChatBackgroundTasks";
import { ChatEmptyState } from "./ChatEmptyState";
import { FindBar } from "@/components/ui/find-bar";
import { ChatItemView } from "./ChatItemView";
import { ChatMinimap, userMessageElement } from "./ChatMinimap";
import { ChatNextStepCard } from "./ChatNextStepCard";
import { ChatStepGroup } from "./ChatStepGroup";
import { ChatTurnFooter } from "./ChatTurnFooter";
import { ChatWorkingLine } from "./ChatWorkingLine";
import { SinceLeftPill } from "./SinceLeftPill";
import { hideQuietBotTurns, isBotInternalMessage } from "./botMessages";
import { repeatedWarningIds } from "./botReplies";
import { openChatDiff, openChatFile } from "./chatFileLinks";
import { isChatUnstarted } from "./chatEvents";
import { noticeTone } from "./chatItemTone";
import {
  ChatTimelineContext,
  type ChatExtensionBlock,
  type ChatTimelineActions,
} from "./chatTimelineContext";
import { parseTaskReport } from "./delegation/taskMessages";
import { computeTurnSummaries } from "./markdownHelpers";
import { minimapEntries as toMinimapEntries, type ChatMinimapEntry } from "./minimapEntries";
import { isPlanLikeItem } from "./planSteps";
import { summarizeSinceLeft } from "./sinceLeft";
import { buildTimeline, estimateEntrySize, type Timeline } from "./timeline";
import { withoutBookkeeping } from "./turnCalls";
import { useArrivals } from "./useArrivals";
import { useChatFind } from "./useChatFind";
import { useChatFixes } from "./useChatFixes";
import { useChatJump } from "./useChatJump";
import { ENTRY_ATTR, findEntry, useReaderScroll } from "./useReaderScroll";
import { useWaitingCalls } from "./useWaitingCalls";
import type { ChatApproval, ChatBackgroundTask, ChatCommand, ChatItem, ChatModelOption, ChatState } from "./types";

const NO_APPROVALS: ChatApproval[] = [];

/** As wide as the message box below: the scrollbar (10px, see globals.css) lies over the margin instead of taking from it. */
const UNDER_SCROLLBAR = "flex min-h-full w-[calc(100%+10px)] pointer-coarse:w-full flex-col";

const smoothly = (): ScrollBehavior => (readMotionLevel() === "full" ? "smooth" : "auto");

/** What the user asked, for the minimap; null for a message an agent or the app sent. */
function askedIn(item: ChatItem): string | null {
  const text = item.text ?? "";
  if (isBotInternalMessage(text) || parseTaskReport(text)) return null;
  return readablePrompt(text).trim().slice(0, 400) || (item.imageCount ? "Sent an attachment" : "Message");
}

/** The conversation above the composer: grouped steps, cards, find, minimap and jump to latest. */
export function ChatTimeline({
  sessionId,
  paneId,
  state,
  approvals: liveApprovals,
  loaded,
  readOnly: watched,
  outOfReach = false,
  adapterId,
  models,
  hiddenItemId,
  botChat,
  bot,
  underDoodle = false,
  extensionBlocks,
  commands,
  onPermission,
  onRecovery,
  onForm,
  onRunShell,
  nextStep,
  onPickNextStep,
  onDismissNextStep,
  onRewind,
  onFork,
  onOpenTask,
  onOpenStarted,
  upNext,
  scrollToEndToken = 0,
}: {
  sessionId: string;
  paneId?: string;
  state: ChatState;
  /** Pending approvals after optimistic dismissal, so waiting lines clear at once. */
  approvals?: ChatApproval[];
  loaded: boolean;
  readOnly: boolean;
  /** The machine it runs on can't be reached: what it is doing now isn't known, and nothing of it can be acted on. */
  outOfReach?: boolean;
  adapterId: string;
  models?: ChatModelOption[];
  /** An item shown elsewhere (the plan docked above the composer). */
  hiddenItemId?: string | null;
  /** The bot's own conversation: quiet turns are hidden. */
  botChat?: boolean;
  /** The bot itself, when this is its own conversation: tracks unread replies. */
  bot?: { id: string; unread?: number } | null;
  /** A doodle lies over the last lines: they scroll clear of it. */
  underDoodle?: boolean;
  extensionBlocks: ChatExtensionBlock[];
  commands?: ChatCommand[];
  onPermission: (itemId: string, approved: boolean) => void;
  onRecovery: (itemId: string, action: string) => void;
  onForm: (itemId: string, approved: boolean) => void;
  onRunShell: (command: string) => void | Promise<void>;
  /** The question the last turn ended on, while it is to be answered. */
  nextStep: ChatItem | null;
  onPickNextStep: (answer: string) => void;
  onDismissNextStep: () => void;
  onRewind?: (item: ChatItem) => void;
  onFork?: (item: ChatItem) => void;
  onOpenTask?: (task: ChatBackgroundTask) => void;
  onOpenStarted?: (sessionId: string) => void;
  /** Said under everything there is: who the next message goes to. */
  upNext?: ReactNode;
  /** Bumped when the user jumps here for a waiting request, to return to the bottom. */
  scrollToEndToken?: number;
}) {
  const readOnly = watched || outOfReach;
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const findOpen = useUI((s) => s.terminalFindOpen && s.focusedSessionId === sessionId);
  const findFocusToken = useUI((s) => s.terminalFindFocusToken);
  const onFix = useChatFixes(sessionId, paneId);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<Timeline | null>(null);
  const followRef = useRef(true);

  useEffect(() => {
    timelineRef.current = null;
  }, [sessionId]);

  const lastItem = state.items[state.items.length - 1];

  // What is drawn here: not what shows elsewhere, and in a bot's own chat not
  // the turns that came to nothing for the user.
  const items = useMemo(() => {
    const shown = withoutBookkeeping(botChat ? hideQuietBotTurns(state.items) : state.items);
    return hiddenItemId ? shown.filter((i) => i.id !== hiddenItemId) : shown;
  }, [botChat, state.items, hiddenItemId]);

  // Rebuilt per update, reusing every entry that didn't change, so memoised
  // rows above a streaming reply skip rendering.
  const timeline = useMemo(() => {
    const next = buildTimeline(items, isPlanLikeItem, timelineRef.current);
    timelineRef.current = next;
    return next;
  }, [items]);
  const entries = timeline.entries;
  // What the user opened, for the rows scrolled off the page (see useKeptOpen).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const kept = useMemo(() => new Map<string, boolean>(), [sessionId]);

  const entryCount = entries.length;
  const allIndices = useMemo(
    () => (findOpen ? Array.from({ length: entryCount }, (_, i) => i) : null),
    [findOpen, entryCount]
  );
  const rangeExtractor = useCallback(
    (range: Range) => (allIndices ? allIndices : defaultRangeExtractor(range)),
    [allIndices]
  );

  const virtualizer = useVirtualizer({
    count: entryCount,
    getScrollElement: () => scrollRef.current,
    getItemKey: (i) => entries[i].key,
    estimateSize: (i) => estimateEntrySize(entries[i]),
    overscan: 4,
    gap: 8,
    rangeExtractor,
  });
  // Compensate scroll only while reading scrolled up or scrolling backward.
  // Adjusting while pinned to bottom fights bottom-following, and adjusting
  // during a downward flick kills WebKit's native momentum scrolling.
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = (item, _delta, instance) =>
    !followRef.current &&
    instance.scrollDirection !== "forward" &&
    item.start < (instance.scrollOffset ?? 0);

  const findEntryIndex = useCallback(
    (id: string) =>
      entries.findIndex((entry) =>
        entry.kind === "steps" ? entry.items.some((it) => it.id === id) : entry.item.id === id
      ),
    [entries]
  );

  const scrollToAnchor = useCallback(
    (anchor: string) => {
      const idx = entries.findIndex((entry) => entry.key === anchor);
      if (idx < 0) return false;
      virtualizer.scrollToIndex(idx, { align: "start" });
      return true;
    },
    [entries, virtualizer]
  );

  // Dynamic measurement can shift offsets after a jump across unmeasured rows,
  // so settle onto the mounted row on the next frame.
  const scrollToEntry = useCallback(
    (idx: number) => {
      if (idx < 0 || idx >= entries.length) return;
      virtualizer.scrollToIndex(idx, { align: "start" });
      const key = entries[idx].key;
      requestAnimationFrame(() => {
        const row = scrollRef.current ? findEntry(scrollRef.current, key) : null;
        if (row) row.scrollIntoView({ block: "start" });
        else virtualizer.scrollToIndex(idx, { align: "start" });
      });
    },
    [entries, virtualizer]
  );

  // The same for the reader who asked to go there: they see which way it went.
  const glideToEntry = useCallback(
    (idx: number) => {
      const scroller = scrollRef.current;
      if (!scroller || idx < 0 || idx >= entries.length) return;
      const { key } = entries[idx];
      const row = findEntry(scroller, key);
      if (!row && readMotionLevel() !== "full") {
        scrollToEntry(idx);
        return;
      }
      if (row) {
        glideToTop(scroller, row);
        return;
      }
      // Off the page: to just short of it first, for its row to be there to aim at.
      const at = virtualizer.getOffsetForIndex(idx, "start")?.[0] ?? 0;
      virtualizer.scrollToOffset(at - Math.sign(at - scroller.scrollTop) * GLIDE_PX);
      requestAnimationFrame(() => {
        const mounted = findEntry(scroller, key);
        if (mounted) glideToTop(scroller, mounted);
        else scrollToEntry(idx);
      });
    },
    [entries, virtualizer, scrollToEntry]
  );

  const listShown = (loaded || state.items.length > 0) && !isChatUnstarted(state);
  // For one render after a switch the state is still the last session's.
  const ready = loaded && state.sessionId === sessionId;
  const isFresh = useArrivals(sessionId, entries, ready);
  const focused = useUI((s) => s.focusedSessionId === sessionId);
  const { pinnedToBottom, away, leftAt, setFollow, scrollToBottom, holdForFold, markSeen, handleScroll } =
    useReaderScroll({
      sessionId,
      scrollRef,
      contentRef: listRef,
      items,
      loaded: ready,
      scrollToAnchor,
      entriesVersion: entries,
      listShown,
    });

  followRef.current = pinnedToBottom;
  const letGo = useCallback(() => setFollow(false), [setFollow]);
  const find = useChatFind(scrollRef, findOpen, letGo);
  const scrollToUnreadItem = useCallback(
    (id: string) => {
      scrollToEntry(findEntryIndex(id));
    },
    [findEntryIndex, scrollToEntry]
  );
  const reading = useBotReading({
    bot: botChat ? bot : null,
    items: state.items,
    loaded: ready,
    working: state.working,
    scrollRef,
    followRef,
    onHoldAtLine: letGo,
    scrollToItem: scrollToUnreadItem,
  });
  const [unreadBelow, setUnreadBelow] = useState(false);
  const syncUnreadBelow = useCallback(() => {
    const el = scrollRef.current;
    if (!el || reading.unread === 0) {
      setUnreadBelow(false);
      return;
    }
    const line = el.querySelector("[data-new-line]");
    if (line) {
      setUnreadBelow(line.getBoundingClientRect().top > el.getBoundingClientRect().bottom - 24);
      return;
    }
    const idx = reading.newFrom ? findEntryIndex(reading.newFrom) : -1;
    const vItems = virtualizer.getVirtualItems();
    if (idx >= 0 && vItems.length > 0) {
      setUnreadBelow(idx > vItems[vItems.length - 1].index);
      return;
    }
    setUnreadBelow(el.scrollHeight - el.scrollTop - el.clientHeight >= 48);
  }, [reading.unread, reading.newFrom, findEntryIndex, virtualizer]);

  // Returning to this bot's tab opens at its first unread reply.
  const wasFocused = useRef(focused);
  useEffect(() => {
    const prev = wasFocused.current;
    wasFocused.current = focused;
    if (focused && !prev && botChat) reading.opened();
  }, [focused, botChat, reading.opened]);

  useEffect(() => {
    syncUnreadBelow();
  }, [items, reading.unread, reading.newFrom, syncUnreadBelow]);

  const jumpToUnread = () => {
    const idx = reading.newFrom ? findEntryIndex(reading.newFrom) : -1;
    if (idx >= 0) {
      setFollow(false);
      glideToEntry(idx);
    } else {
      scrollToBottom(true);
    }
    setUnreadBelow(false);
  };

  const unreadFrameRef = useRef(0);
  useEffect(() => () => {
    if (unreadFrameRef.current) cancelAnimationFrame(unreadFrameRef.current);
  }, []);
  const onTimelineScroll = useCallback(() => {
    handleScroll();
    reading.scrolled();
    if (reading.unread > 0 && !unreadFrameRef.current) {
      unreadFrameRef.current = requestAnimationFrame(() => {
        unreadFrameRef.current = 0;
        syncUnreadBelow();
      });
    }
  }, [handleScroll, reading.scrolled, reading.unread, syncUnreadBelow]);

  const repeatedWarnings = useMemo(() => (botChat ? repeatedWarningIds(items) : null), [botChat, items]);

  useChatJump({ sessionId, items, ready, whole: true, scrollRef, search: find.search, setFollow });

  // A message just sent is followed to the bottom; one that was already there
  // (history loading, a session shown again) leaves the reader's place alone.
  const lastUserId = lastItem?.kind === "user" ? lastItem.id : null;
  const sentRef = useRef({ sessionId, lastUserId, ready });
  useEffect(() => {
    const prev = sentRef.current;
    sentRef.current = { sessionId, lastUserId, ready };
    if (lastUserId && prev.ready && prev.sessionId === sessionId && prev.lastUserId !== lastUserId) {
      setFollow(true);
      reading.sent();
    }
  }, [sessionId, lastUserId, ready, setFollow, reading.sent]);

  // Streaming tail length, so the pinned view follows tokens.
  const tailSig = `${state.items.length}:${lastItem?.id || ""}:${lastItem?.text?.length || 0}:${lastItem?.result?.length || 0}:${state.working ? 1 : 0}:${state.backgroundTasks?.length || 0}`;
  useEffect(() => {
    if (!pinnedToBottom || findOpen) return;
    scrollToBottom(false);
  }, [tailSig, pinnedToBottom, findOpen, scrollToBottom]);

  useEffect(() => {
    if (!scrollToEndToken) return;
    scrollToBottom(false);
  }, [scrollToEndToken, scrollToBottom]);

  const approvals = liveApprovals ?? state.approvals ?? NO_APPROVALS;
  const waitingCalls = useWaitingCalls(approvals, state.items);

  const sinceLeft = useMemo(() => {
    if (!away) return null;
    const from = leftAt ? items.findIndex((it) => it.id === leftAt) : -1;
    return summarizeSinceLeft(from < 0 ? [] : items.slice(from + 1), approvals, state.working);
  }, [away, leftAt, items, approvals, state.working]);
  // The step a jump is for, which its group opens to show.
  const [revealId, setRevealId] = useState<string | null>(null);
  const goToNew = () => {
    const errorId = sinceLeft?.errorItemId;
    if (errorId) {
      setRevealId(errorId);
      markSeen();
      return;
    }
    scrollToBottom(true);
    if (sinceLeft?.target !== "approval") return;
    // The request stands above the message box, outside the conversation.
    const panel = scrollRef.current?.closest('[data-chat="panel"]');
    panel?.querySelector<HTMLElement>('[data-chat="approval-card"]')?.focus();
  };
  useEffect(() => {
    if (!revealId) return;
    letGo();
    const idx = findEntryIndex(revealId);
    if (idx >= 0) virtualizer.scrollToIndex(idx, { align: "center" });
    // After the group it is in has opened.
    const frame = requestAnimationFrame(() => {
      const id = CSS.escape(revealId);
      scrollRef.current
        ?.querySelector(`[data-chat-item="${id}"], [${ENTRY_ATTR}="${id}"]`)
        ?.scrollIntoView({ behavior: smoothly(), block: "center" });
      setRevealId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [revealId, findEntryIndex, virtualizer, letGo]);

  // A failed turn already shows as a card; the banner is for errors nothing else shows.
  const tailError = useMemo(() => {
    const tail = state.items.slice(-3);
    // A usage limit is what the turn is waiting on, whatever else it said.
    const limit = tail.findLast((it) => it.kind === "notice" && !!it.limit);
    if (limit) return limit.id;
    for (let i = tail.length - 1; i >= 0; i--) {
      const it = tail[i];
      if (it.kind === "error" || (it.kind === "notice" && noticeTone(it) === "error")) return it.id;
    }
    return null;
  }, [state.items]);
  const showStateError =
    !!state.error && !tailError && !state.items.slice(-3).some((i) => i.kind === "recovery");

  const minimapRef = useRef<ChatMinimapEntry[]>([]);
  const minimapEntries = useMemo(
    () => (minimapRef.current = toMinimapEntries(items, state.working, askedIn, minimapRef.current)),
    [items, state.working]
  );

  // Files changed and time taken (or when the bot spoke), keyed by the last item id of each completed turn.
  const turnSummaries = useMemo(
    () =>
      computeTurnSummaries(
        botChat ? state.items : items,
        state.working,
        cwd,
        !!botChat,
        botChat ? new Set(items.map((it) => it.id)) : undefined
      ),
    [botChat, state.items, items, state.working, cwd]
  );

  const jumpToMessage = useCallback(
    (id: string) => {
      const idx = findEntryIndex(id);
      if (idx < 0) return;
      setFollow(false);
      glideToEntry(idx);
    },
    [findEntryIndex, setFollow, glideToEntry]
  );

  // Locate each user message for the minimap, reporting +/-Infinity when virtualized off screen.
  const minimapTopOf = useCallback(
    (id: string): number => {
      const scroller = scrollRef.current;
      if (!scroller) return Number.POSITIVE_INFINITY;
      const el = userMessageElement(scroller, id);
      if (el) return el.getBoundingClientRect().top;
      const vItems = virtualizer.getVirtualItems();
      const idx = findEntryIndex(id);
      if (vItems.length === 0 || idx < 0) return Number.POSITIVE_INFINITY;
      if (idx < vItems[0].index) return Number.NEGATIVE_INFINITY;
      if (idx > vItems[vItems.length - 1].index) return Number.POSITIVE_INFINITY;
      const item = vItems.find((v) => v.index === idx);
      return item
        ? scroller.getBoundingClientRect().top + item.start - scroller.scrollTop
        : Number.POSITIVE_INFINITY;
    },
    [virtualizer, findEntryIndex]
  );

  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  const onOpenDiff = useCallback((path: string) => openChatDiff(projectId, cwd, path), [projectId, cwd]);
  const openTurnChanges = useCallback(
    (firstFile: string) => {
      if (projectId && cwd) {
        openReview(projectId, cwd, "uncommitted");
        return;
      }
      void openChatDiff(projectId, cwd, firstFile);
    },
    [projectId, cwd]
  );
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
      waitingCalls,
      onRewind: readOnly ? undefined : onRewind,
      onFork,
      branchBlocked,
      onOpenTask,
      onOpenStarted,
      extensionBlocks,
      commands,
      kept,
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
      waitingCalls,
      onRewind,
      onFork,
      branchBlocked,
      onOpenTask,
      onOpenStarted,
      extensionBlocks,
      commands,
      kept,
    ]
  );

  const stopTask = useCallback((task: ChatBackgroundTask) => ChatStopTask(sessionId, task.id), [sessionId]);
  const closeFind = useCallback(() => uiStore.set({ terminalFindOpen: false }), []);
  const backgroundTasks = state.backgroundTasks || [];

  return (
    <ChatTimelineContext.Provider value={actions}>
      <div className="@container/chat-body relative min-h-0 flex-1">
        <div ref={scrollRef} onScroll={onTimelineScroll} className="relative h-full select-text overflow-x-hidden overflow-y-scroll">
          {!loaded && state.items.length === 0 ? (
            <div className="flex h-full items-center justify-center gap-2 px-6 py-10 text-sm text-muted-foreground">
              <ChatOrb size={18} />
              <span>Loading conversation…</span>
            </div>
          ) : isChatUnstarted(state) ? (
            <div className={UNDER_SCROLLBAR}>
              {state.items.length > 0 ? (
                <div className="mx-auto w-full max-w-[1024px] space-y-3 px-2.5 pt-6 @md/chat-panel:px-6">
                  {state.items.map((item) => (
                    <ChatItemView key={item.id} item={item} />
                  ))}
                </div>
              ) : null}
              <div className="flex min-w-0 flex-1 items-center">
                <ChatEmptyState sessionId={sessionId} adapterId={adapterId} state={state} models={models} />
              </div>
            </div>
          ) : (
            <div className={UNDER_SCROLLBAR}>
            <div
              ref={listRef}
              onClickCapture={(e) => {
                if (state.working || !(e.target instanceof Element)) return;
                if (e.target.closest("button[aria-expanded]")) holdForFold();
              }}
              className={cn(
                "mx-auto flex w-full max-w-5xl flex-1 flex-col gap-2 px-2.5 pt-6 @md/chat-panel:px-6",
                underDoodle ? "pb-14" : "pb-6"
              )}
            >
              <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                {virtualizer.getVirtualItems().map((vi) => {
                  const entry = entries[vi.index];
                  if (!entry) return null;
                  if (entry.kind === "steps") {
                    const lastStepId = entry.items[entry.items.length - 1]?.id;
                    const summary = lastStepId ? turnSummaries.get(lastStepId) : undefined;
                    return (
                      <div
                        key={vi.key}
                        data-index={vi.index}
                        ref={virtualizer.measureElement}
                        className="absolute left-0 top-0 w-full"
                        style={{ transform: `translateY(${vi.start}px)` }}
                        {...{ [ENTRY_ATTR]: entry.key }}
                      >
                        <ChatStepGroup
                          items={entry.items}
                          sub={entry.sub}
                          reveal={!!revealId && entry.items.some((it) => it.id === revealId)}
                        />
                        {summary ? <ChatTurnFooter summary={summary} onReview={openTurnChanges} /> : null}
                      </div>
                    );
                  }
                  const item = entry.item;
                  const said = item.kind === "user" || item.kind === "assistant";
                  const summary = turnSummaries.get(item.id);
                  return (
                    <div
                      key={vi.key}
                      data-index={vi.index}
                      ref={virtualizer.measureElement}
                      className="absolute left-0 top-0 w-full"
                      style={{ transform: `translateY(${vi.start}px)` }}
                      {...{ [ENTRY_ATTR]: entry.key }}
                    >
                      {item.id === reading.newFrom ? <BotNewLine /> : null}
                      {/* On a box of its own: the row's transform is its place. */}
                      <div className={said && isFresh(entry.key) ? "chat-enter" : undefined}>
                        <ChatItemView
                          item={item}
                          botReply={botChat}
                          warned={repeatedWarnings?.has(item.id)}
                          onPermission={onPermission}
                          onRecovery={onRecovery}
                          onForm={onForm}
                        />
                      </div>
                      {summary ? <ChatTurnFooter summary={summary} onReview={openTurnChanges} /> : null}
                    </div>
                  );
                })}
              </div>

              {nextStep ? (
                <ChatNextStepCard item={nextStep} shortcut onPick={onPickNextStep} onDismiss={onDismissNextStep} />
              ) : null}

              {outOfReach ? null : <ChatBackgroundTasks tasks={backgroundTasks} onOpen={onOpenTask} onStop={readOnly ? undefined : stopTask} />}

              {upNext}

              {/* Not while it waits on the user: then the step and the request say so. */}
              {state.working && approvals.length === 0 && !outOfReach ? (
                <ChatWorkingLine
                  activity={state.activity}
                  startedAt={state.turnStartedAt}
                  newest={state.newest}
                  liveItem={lastItem && lastItem.kind !== "user" ? lastItem : undefined}
                />
              ) : null}

              {showStateError ? (
                <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm break-words text-destructive">
                  {state.error}
                </div>
              ) : null}
            </div>
            </div>
          )}
        </div>

        {findOpen ? (
          <FindBar
            query={find.query}
            current={find.current}
            count={find.count}
            focusToken={findFocusToken}
            placeholder="Find in conversation"
            onQuery={find.search}
            onStep={find.step}
            onClose={closeFind}
          />
        ) : null}
        <ChatMinimap entries={minimapEntries} scrollRef={scrollRef} topOf={minimapTopOf} onJump={jumpToMessage} />

        {sinceLeft && state.items.length > 0 ? (
          <SinceLeftPill since={sinceLeft} raised={underDoodle} onGo={goToNew} />
        ) : reading.unread > 0 && unreadBelow ? (
          <BotUnreadJumpPill
            count={reading.unread}
            onClick={jumpToUnread}
            className={cn("absolute left-1/2 z-10 -translate-x-1/2", underDoodle ? "bottom-12" : "bottom-3")}
          />
        ) : null}
      </div>
    </ChatTimelineContext.Provider>
  );
}
