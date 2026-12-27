import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, FileDiff } from "lucide-react";
import { ExtensionMessageActions } from "@/features/extensions";
import type { ExtensionMessageAction } from "@/features/extensions/types";
import { openAbsoluteFile } from "@/features/files/open";
import { ChatOrb } from "@/features/orb";
import { openReview } from "@/features/review/openReview";
import { formatElapsed } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { ChatBackgroundTasks } from "./ChatBackgroundTasks";
import { ChatEmptyState } from "./ChatEmptyState";
import { ChatFindBar } from "./ChatFindBar";
import { ChatItemView } from "./ChatItemView";
import { ChatMinimap, userMessageElement, type ChatMinimapEntry } from "./ChatMinimap";
import { ChatNextStepCard } from "./ChatNextStepCard";
import { ChatStepGroup } from "./ChatStepGroup";
import { ChatWorkingLine } from "./ChatWorkingLine";
import { hideQuietBotTurns } from "./botMessages";
import { openChatDiff, openChatFile } from "./chatFileLinks";
import { isChatUnstarted } from "./chatEvents";
import { noticeTone } from "./chatItemTone";
import {
  ChatTimelineContext,
  type ChatExtensionBlock,
  type ChatTimelineActions,
} from "./chatTimelineContext";
import {
  closingReplyPreview,
  computeTurnSummaries,
  splitPathAndLine,
} from "./markdownHelpers";
import { isPlanLikeItem } from "./planSteps";
import { buildTimeline, type Timeline } from "./timeline";
import { withoutBookkeeping } from "./turnCalls";
import { useChatFind } from "./useChatFind";
import { useChatFixes } from "./useChatFixes";
import { ENTRY_ATTR, useReaderScroll } from "./useReaderScroll";
import type { ChatBackgroundTask, ChatCommand, ChatItem, ChatModelOption, ChatState } from "./types";

/** Keep the live tail mounted; grow upward on demand for long chats. */
const CHAT_MOUNT_TAIL = 80;
// Rows this close to the end are always laid out; older ones skip layout and
// paint while off screen.
const ALWAYS_LAID_OUT = 6;

/** The conversation above the composer: grouped steps, cards, find, minimap and jump to latest. */
export function ChatTimeline({
  sessionId,
  paneId,
  state,
  loaded,
  readOnly,
  adapterId,
  models,
  hiddenItemId,
  botChat,
  underDoodle = false,
  messageActions,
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
}: {
  sessionId: string;
  paneId?: string;
  state: ChatState;
  loaded: boolean;
  readOnly: boolean;
  adapterId: string;
  models?: ChatModelOption[];
  /** An item shown elsewhere (the plan docked above the composer). */
  hiddenItemId?: string | null;
  /** The bot's own conversation: quiet turns are hidden. */
  botChat?: boolean;
  /** A doodle lies over the last lines: they scroll clear of it. */
  underDoodle?: boolean;
  messageActions: Array<ExtensionMessageAction & { extensionId: string }>;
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
}) {
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const findOpen = useUI((s) => s.terminalFindOpen && s.focusedSessionId === sessionId);
  const findFocusToken = useUI((s) => s.terminalFindFocusToken);
  const onFix = useChatFixes(sessionId, paneId);
  const [mountTail, setMountTail] = useState(CHAT_MOUNT_TAIL);
  const [pendingJump, setPendingJump] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<Timeline | null>(null);

  useEffect(() => {
    timelineRef.current = null;
  }, [sessionId]);

  // Find searches what is mounted, so the whole conversation is mounted while it's open.
  useEffect(() => {
    if (findOpen) setMountTail(Number.POSITIVE_INFINITY);
  }, [findOpen]);
  const find = useChatFind(scrollRef, findOpen);

  const lastItem = state.items[state.items.length - 1];

  // What is drawn here: not what shows elsewhere, and in a bot's own chat not
  // the turns that came to nothing for the user.
  const items = useMemo(() => {
    const shown = withoutBookkeeping(botChat ? hideQuietBotTurns(state.items) : state.items);
    return hiddenItemId ? shown.filter((i) => i.id !== hiddenItemId) : shown;
  }, [botChat, state.items, hiddenItemId]);
  const hiddenCount = Math.max(0, items.length - mountTail);
  const visibleItems = useMemo(
    () => (hiddenCount > 0 ? items.slice(hiddenCount) : items),
    [items, hiddenCount]
  );

  // Rebuilt per update, reusing every entry that didn't change, so memoised
  // rows above a streaming reply skip rendering.
  const timeline = useMemo(() => {
    const next = buildTimeline(visibleItems, state.working, isPlanLikeItem, timelineRef.current);
    timelineRef.current = next;
    return next;
  }, [visibleItems, state.working]);
  const entries = timeline.entries;

  const listShown = state.items.length > 0 || (loaded && !!state.error);
  // For one render after a switch the state is still the last session's.
  const ready = loaded && state.sessionId === sessionId;
  const { pinnedToBottom, setFollow, handleScroll } = useReaderScroll({
    sessionId,
    scrollRef,
    contentRef: listRef,
    items,
    loaded: ready,
    mountTail,
    setMountTail,
    defaultMountTail: CHAT_MOUNT_TAIL,
    entriesVersion: entries,
    listShown,
  });

  // A message just sent is followed to the bottom; one that was already there
  // (history loading, a session shown again) leaves the reader's place alone.
  const lastUserId = lastItem?.kind === "user" ? lastItem.id : null;
  const sentRef = useRef({ sessionId, lastUserId, ready });
  useEffect(() => {
    const prev = sentRef.current;
    sentRef.current = { sessionId, lastUserId, ready };
    if (lastUserId && prev.ready && prev.sessionId === sessionId && prev.lastUserId !== lastUserId) {
      setFollow(true);
    }
  }, [sessionId, lastUserId, ready, setFollow]);

  // Streaming tail length, so the pinned view follows tokens.
  const tailSig = `${state.items.length}:${lastItem?.id || ""}:${lastItem?.text?.length || 0}:${lastItem?.result?.length || 0}:${state.working ? 1 : 0}:${state.backgroundTasks?.length || 0}`;
  useEffect(() => {
    if (!pinnedToBottom || findOpen) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [tailSig, pinnedToBottom, findOpen]);

  const jumpToBottom = useCallback(() => {
    setFollow(true);
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [setFollow]);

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

  // The user's messages + closing reply preview, for the minimap; same array while unchanged.
  const minimapRef = useRef<ChatMinimapEntry[]>([]);
  const minimapEntries = useMemo(() => {
    const next: ChatMinimapEntry[] = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind !== "user" || !it.text?.trim()) continue;
      let closing = "";
      for (let j = i + 1; j < items.length; j++) {
        const after = items[j];
        if (after.kind === "user") break;
        if (after.kind === "assistant" && after.text?.trim()) {
          closing = after.text;
        }
      }
      const reply = closing ? closingReplyPreview(closing) : undefined;
      next.push(reply ? { id: it.id, prompt: it.text.trim(), reply } : { id: it.id, prompt: it.text.trim() });
    }
    const prev = minimapRef.current;
    if (
      prev.length === next.length &&
      prev.every((e, i) => e.id === next[i].id && e.prompt === next[i].prompt && e.reply === next[i].reply)
    ) {
      return prev;
    }
    minimapRef.current = next;
    return next;
  }, [items]);

  // Per-turn edited files & duration summary, keyed by the last item id of each completed turn.
  const turnSummaries = useMemo(
    () => computeTurnSummaries(items, state.working, cwd),
    [items, state.working, cwd]
  );

  const jumpToMessage = useCallback(
    (id: string) => {
      const scroller = scrollRef.current;
      const el = scroller ? userMessageElement(scroller, id) : null;
      if (el) {
        setFollow(false);
        el.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
      // Out of the mounted tail: mount from it, then jump once it's laid out.
      const at = items.findIndex((i) => i.id === id);
      if (at < 0) return;
      setMountTail(Math.max(mountTail, items.length - at + CHAT_MOUNT_TAIL / 2));
      setPendingJump(id);
    },
    [items, mountTail, setFollow]
  );

  useEffect(() => {
    if (!pendingJump) return;
    const scroller = scrollRef.current;
    const el = scroller ? userMessageElement(scroller, pendingJump) : null;
    setPendingJump(null);
    if (el) {
      setFollow(false);
      el.scrollIntoView({ block: "start" });
    }
  }, [pendingJump, entries, setFollow]);

  const blocksKey = JSON.stringify(extensionBlocks);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableBlocks = useMemo(() => extensionBlocks, [blocksKey]);
  const onOpenFile = useCallback(
    (rawPath: string) => {
      const { path: cleanPath, line } = splitPathAndLine(rawPath);
      if (line !== undefined) {
        const abs =
          cleanPath.startsWith("/") || !cwd
            ? cleanPath
            : `${cwd.replace(/\/+$/, "")}/${cleanPath.replace(/^\.\//, "")}`;
        openAbsoluteFile(abs, line);
        return;
      }
      openChatFile(cwd, cleanPath);
    },
    [cwd]
  );
  const onOpenDiff = useCallback((path: string) => openChatDiff(projectId, cwd, path), [projectId, cwd]);
  const openTurnChanges = useCallback(
    (firstFile: string) => {
      if (projectId && cwd) {
        openReview(projectId, cwd, "uncommitted");
        return;
      }
      openChatDiff(projectId, cwd, firstFile);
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
      onRewind: readOnly ? undefined : onRewind,
      onFork,
      branchBlocked,
      onOpenTask,
      extensionBlocks: stableBlocks,
      commands,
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
      onOpenTask,
      stableBlocks,
      commands,
    ]
  );

  const closeFind = useCallback(() => uiStore.set({ terminalFindOpen: false }), []);
  const backgroundTasks = state.backgroundTasks || [];

  return (
    <ChatTimelineContext.Provider value={actions}>
      <div className="relative min-h-0 flex-1">
        <div ref={scrollRef} onScroll={handleScroll} className="relative h-full overflow-y-auto">
          {!loaded && state.items.length === 0 ? (
            <div className="flex h-full items-center justify-center gap-2 px-6 py-10 text-[13px] text-muted-foreground">
              <ChatOrb size={18} />
              <span>Loading conversation…</span>
            </div>
          ) : isChatUnstarted(state) ? (
            <div className="flex min-h-full flex-col">
              {state.items.length > 0 ? (
                <div className="mx-auto w-full max-w-[1024px] space-y-3 px-6 pt-6">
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
            <div
              ref={listRef}
              className={cn(
                "mx-auto flex min-h-full w-full max-w-5xl flex-col gap-2 px-6 pt-6",
                underDoodle ? "pb-14" : "pb-6"
              )}
            >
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
                // Older rows cost no layout or paint off screen. Disabled while find is
                // open so CSS highlights and scrollIntoView reach every message.
                const lazy =
                  !findOpen && i < entries.length - ALWAYS_LAID_OUT
                    ? "-mx-6 px-6 [contain-intrinsic-size:auto_80px] [content-visibility:auto]"
                    : undefined;
                if (entry.kind === "steps") {
                  const lastStepId = entry.items[entry.items.length - 1]?.id;
                  const summary = lastStepId ? turnSummaries.get(lastStepId) : undefined;
                  return (
                    <div key={entry.key} className={lazy} {...{ [ENTRY_ATTR]: entry.key }}>
                      <ChatStepGroup items={entry.items} live={entry.live} sub={entry.sub} />
                      {summary ? (
                        <div className="mt-1 flex items-center">
                          <button
                            type="button"
                            onClick={() => openTurnChanges(summary.files[0])}
                            title={summary.files.slice(0, 8).join("\n")}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                          >
                            <FileDiff className="size-3 shrink-0 opacity-75" />
                            <span>
                              {summary.files.length === 1
                                ? "1 file changed"
                                : `${summary.files.length} files changed`}
                            </span>
                            {summary.durationMs >= 1000 ? (
                              <span className="tabular-nums text-muted-foreground/75">
                                · {formatElapsed(summary.durationMs)}
                              </span>
                            ) : null}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  );
                }
                const item = entry.item;
                const summary = turnSummaries.get(item.id);
                return (
                  <div key={entry.key} className={lazy} {...{ [ENTRY_ATTR]: entry.key }}>
                    <ChatItemView
                      item={item}
                      onPermission={onPermission}
                      onRecovery={onRecovery}
                      onForm={onForm}
                    />
                    {summary ? (
                      <div className="mt-1.5 flex items-center">
                        <button
                          type="button"
                          onClick={() => openTurnChanges(summary.files[0])}
                          title={summary.files.slice(0, 8).join("\n")}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[11.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
                        >
                          <FileDiff className="size-3 shrink-0 opacity-75" />
                          <span>
                            {summary.files.length === 1
                              ? "1 file changed"
                              : `${summary.files.length} files changed`}
                          </span>
                          {summary.durationMs >= 1000 ? (
                            <span className="tabular-nums text-muted-foreground/75">
                              · {formatElapsed(summary.durationMs)}
                            </span>
                          ) : null}
                        </button>
                      </div>
                    ) : null}
                    {!readOnly && (item.kind === "user" || item.kind === "assistant") ? (
                      <ExtensionMessageActions
                        actions={messageActions}
                        role={item.kind === "user" ? "user" : "assistant"}
                      />
                    ) : null}
                  </div>
                );
              })}

              {nextStep ? (
                <ChatNextStepCard item={nextStep} shortcut onPick={onPickNextStep} onDismiss={onDismissNextStep} />
              ) : null}

              <ChatBackgroundTasks tasks={backgroundTasks} onOpen={onOpenTask} />

              {state.working ? (
                <ChatWorkingLine
                  sessionId={sessionId}
                  activity={state.activity}
                  liveItem={lastItem && lastItem.kind !== "user" ? lastItem : undefined}
                />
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
            focusToken={findFocusToken}
            onQuery={find.search}
            onStep={find.step}
            onClose={closeFind}
          />
        ) : null}
        <ChatMinimap entries={minimapEntries} scrollRef={scrollRef} onJump={jumpToMessage} />

        {!pinnedToBottom && state.items.length > 0 ? (
          <div
            className={cn(
              "pointer-events-none absolute inset-x-0 z-20 flex justify-center",
              underDoodle ? "bottom-11" : "bottom-2"
            )}
          >
            <button
              type="button"
              onClick={jumpToBottom}
              className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-border/70 bg-popover/95 px-3 py-1 text-[12px] text-muted-foreground shadow-md backdrop-blur transition-colors hover:text-foreground"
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
