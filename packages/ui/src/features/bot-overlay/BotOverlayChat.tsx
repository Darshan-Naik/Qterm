import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { ArrowLeft, ArrowUp, ArrowUpRight, Loader2, Square, X } from "lucide-react";
import { toast } from "sonner";
import {
  ChatInterrupt,
  ChatRespondApproval,
  ChatRespondForm,
  ChatRespondPermission,
  ChatRespondRecovery,
  ChatRunShell,
  ChatSteer,
  HandleDeepLink,
} from "../../../wailsjs/go/main/App";
import { BrowserOpenURL, EventsOn } from "../../../wailsjs/runtime/runtime";
import { ApprovalKeysContext, useApprovalKeys } from "@/features/approvals";
import { ChatApprovalBanner } from "@/features/chat/ChatApprovalBanner";
import { ChatItemView } from "@/features/chat/ChatItemView";
import { ChatNextStepCard } from "@/features/chat/ChatNextStepCard";
import { ChatPlanCard } from "@/features/chat/ChatPlanCard";
import { showsInBotPopover } from "@/features/chat/botMessages";
import { repeatedWarningIds } from "@/features/chat/botReplies";
import { computeTurnSummaries } from "@/features/chat/markdownHelpers";
import { findDockedPlan } from "@/features/chat/planSteps";
import type { ChatApprovalResponse } from "@/features/chat/types";
import { useChatSession } from "@/features/chat/useChatSession";
import { useNextStep } from "@/features/chat/useNextStep";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import {
  DictateButton,
  DictationView,
  useDictation,
  useDictationEscape,
  useInlineDictation,
} from "@/features/dictation";
import { PromptInput, usePromptInput, usePromptMenu } from "@/features/prompt";
import { formatDateTime, formatMessageTime } from "@/lib/formatTime";
import { inkOf } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { BotFace } from "@/features/bots/BotFace";
import { BotNewLine } from "@/features/bots/BotNewLine";
import { botPose } from "@/features/bots/botPose";
import { BotUnreadJumpPill } from "@/features/bots/BotUnreadJumpPill";
import { useBotReading } from "@/features/bots/useBotReading";
import { useExtensionRuntime } from "@/features/extensions/useExtensionRuntime";
import { BackToBotPicker, GetBotOverlay, HideBotOverlayChat, PickBotBubbleMenu } from "./botOverlayApi";
import { snapshotFaceBot } from "./snapshotFaceBot";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlayChatAnchor, BotOverlaySnapshot } from "./types";
import { useBotSessionAnim } from "./useBotSessionAnim";
import { BotChatResizeGrip } from "./BotChatResizeGrip";

function botIdFromQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("bot") || "";
}

// The popover keeps the recent end of a long conversation; the rest is a click
// away in the app.
const MAX_MESSAGES = 150;
// Closer to the bottom than this is still following along.
const FOLLOW_PX = 48;

/**
 * Links in a reply open outside this window, which has no workspace: a session
 * in the app, a web page in the system browser.
 */
function openLinkOutside(e: ReactMouseEvent<HTMLDivElement>) {
  const target = e.target as HTMLElement;
  const session = target.closest?.("[data-session]")?.getAttribute("data-session");
  const href = session
    ? `qterm://session/${session}`
    : (target.closest?.("[data-href]")?.getAttribute("data-href") ?? target.closest?.("a")?.getAttribute("href") ?? "");
  if (!/^(https?:|mailto:|qterm:)/i.test(href)) return;
  e.preventDefault();
  e.stopPropagation();
  if (/^qterm:/i.test(href)) void HandleDeepLink(href);
  else BrowserOpenURL(href);
}

/** Compact always-on-top chat popover for one standing bot. Quiet chrome. */
export function BotOverlayChat() {
  const botID = botIdFromQuery();
  useExtensionRuntime();
  useTransparentWindow();
  const [snap, setSnap] = useState<BotOverlaySnapshot | null | undefined>(undefined);
  const [anchor, setAnchor] = useState<BotOverlayChatAnchor>({ side: "right", arrowY: 40 });
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [shownTick, setShownTick] = useState(0);
  const [unreadBelow, setUnreadBelow] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const { inputRef, elementRef } = usePromptInput();

  const refresh = useCallback(async () => {
    if (!botID) {
      setSnap(null);
      return;
    }
    try {
      const next = await GetBotOverlay(botID);
      setSnap(next);
      if (next?.chatAnchor?.side) {
        setAnchor({
          side: next.chatAnchor.side === "left" ? "left" : "right",
          arrowY: next.chatAnchor.arrowY || 40,
        });
      }
    } catch {
      setSnap(null);
    }
  }, [botID]);

  useEffect(() => {
    void refresh();
    const offs = [
      EventsOn("bot-overlay:changed", (id: string) => {
        if (!id || id === botID) void refresh();
      }),
      EventsOn("bots:changed", () => void refresh()),
      EventsOn("bot-overlay:chat-shown", (id: string) => {
        if (id === botID) void refresh();
      }),
      EventsOn(
        "bot-overlay:chat-anchor",
        (payload: { botId?: string; side?: string; arrowY?: number }) => {
          if (payload?.botId !== botID) return;
          setAnchor({
            side: payload.side === "left" ? "left" : "right",
            arrowY: typeof payload.arrowY === "number" ? payload.arrowY : 40,
          });
        }
      ),
    ];
    return () => offs.forEach((off) => off?.());
  }, [botID, refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        void HideBotOverlayChat(botID);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [botID]);

  const sessionId = snap?.sessionId || "";
  useEffect(() => {
    const off = EventsOn("bot-overlay:chat-shown", (id: string) => {
      if (id !== botID) return;
      following.current = true;
      setShownTick((n) => n + 1);
      inputRef.current?.focus();
    });
    return () => off?.();
  }, [botID]);
  const { status: anim, failed } = useBotSessionAnim(sessionId);
  const { state, approvals, commands, modelsSnap, loaded, dismissApproval } = useChatSession(sessionId);
  const reading = useBotReading({
    bot: snap ? { id: snap.id, unread: snap.unread } : null,
    items: state.items,
    loaded: loaded && !!snap,
    working: state.working,
    scrollRef,
    followRef: following,
  });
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
    setUnreadBelow(el.scrollHeight - el.scrollTop - el.clientHeight >= FOLLOW_PX);
  }, [reading.unread]);

  useEffect(() => {
    if (shownTick > 0) reading.opened();
  }, [shownTick, reading.opened]);

  const jumpToNew = () => {
    const el = scrollRef.current;
    if (!el) return;
    const still = document.documentElement.dataset.motion === "off";
    const line = el.querySelector("[data-new-line]");
    if (line) {
      line.scrollIntoView({ behavior: still ? "auto" : "smooth", block: "start" });
    } else {
      following.current = true;
      el.scrollTo({ top: el.scrollHeight, behavior: still ? "auto" : "smooth" });
    }
    setUnreadBelow(false);
  };

  const sendDraft = async () => {
    const text = draft.trim();
    if (!text || !snap?.sessionId || sending) return;
    setDraft("");
    setSending(true);
    try {
      // Into the turn it is on, as in the app: it isn't kept waiting.
      await ChatSteer(snap.sessionId, text, []);
      following.current = true;
      reading.sent();
    } catch (e) {
      setDraft(text);
      toast.error(String((e as { message?: string })?.message || e || "Could not send message"));
    } finally {
      setSending(false);
    }
  };

  const menu = usePromptMenu({
    value: draft,
    onChange: setDraft,
    inputRef,
    adapterId: modelsSnap?.adapterId,
    sessionId,
    commands,
  });
  const dictating = useInlineDictation(elementRef);
  const dictation = useDictation();
  useDictationEscape();
  const boxRef = useRef<HTMLDivElement>(null);
  const { keys: approvalKeys, onKeyDownCapture: onBoxKey } = useApprovalKeys({
    boxRef,
    boxEmpty: !draft && !dictating,
    focusBox: () => inputRef.current?.focus(),
  });
  const dockedPlan = useMemo(() => findDockedPlan(state.items), [state.items]);
  const { nextStep, dismissNextStep } = useNextStep(
    sessionId,
    state.items,
    state.working || approvals.length > 0
  );
  const messages = useMemo(() => state.items.filter(showsInBotPopover), [state.items]);
  const visibleItems = messages.length > MAX_MESSAGES ? messages.slice(-MAX_MESSAGES) : messages;
  const repeatedWarnings = useMemo(() => repeatedWarningIds(visibleItems), [visibleItems]);
  const turnSummaries = useMemo(
    () =>
      computeTurnSummaries(
        state.items,
        state.working,
        "",
        true,
        new Set(visibleItems.map((it) => it.id))
      ),
    [state.items, state.working, visibleItems]
  );

  // Newest in view, unless the reader scrolled up or opened on unread replies.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && following.current) el.scrollTop = el.scrollHeight;
    syncUnreadBelow();
  }, [state.items.length, state.working, state.activity, approvals.length, dockedPlan?.steps.length, shownTick, reading.unread, reading.newFrom, syncUnreadBelow]);

  if (snap === undefined) {
    return (
      <div className="flex h-full items-center justify-center gap-2 bg-transparent p-3 text-sm text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Loading…
      </div>
    );
  }

  if (!botID || !sessionId) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent p-3 text-sm text-muted-foreground">
        Bot unavailable
      </div>
    );
  }

  return (
    <div className="relative h-full bg-transparent p-4">
      <div className="relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-popover text-foreground shadow-[0_6px_16px_rgba(0,0,0,0.28),0_2px_6px_rgba(0,0,0,0.16)] ring-1 ring-white/[0.04]">
        <div className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        {snap?.others ? (
          <IconButton label="All bots" className="-ml-1.5" onClick={() => void BackToBotPicker(botID)}>
            <ArrowLeft />
          </IconButton>
        ) : null}
        <BotFace
          bot={snapshotFaceBot(snap)}
          pose={botPose({
            session: anim,
            failed,
            live: snap?.liveJobs ?? 0,
            needsYou: snap?.needsYouJobs ?? 0,
          })}
          size={28}
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="truncate text-sm font-semibold leading-tight"
              style={snap?.color ? { color: inkOf(snap.color) } : undefined}
            >
              {snap?.name || "Bot"}
            </span>
            {(snap?.needsYouJobs ?? 0) > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-status-waiting/15 px-1.5 py-px text-micro font-medium text-status-waiting">
                <span className="size-1.5 rounded-full bg-status-waiting" />
                {snap!.needsYouJobs} {snap!.needsYouJobs === 1 ? "needs you" : "need you"}
              </span>
            ) : (snap?.liveJobs ?? 0) > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-status-running/15 px-1.5 py-px text-micro font-medium text-status-running">
                <span className="size-1.5 animate-pulse rounded-full bg-status-running" />
                {snap!.liveJobs} running
              </span>
            ) : null}
          </div>
          {snap?.purpose ? (
            <div className="truncate text-meta text-muted-foreground">{snap.purpose}</div>
          ) : null}
        </div>
        <IconButton
          label="Open in Qterm"
          onClick={() => void PickBotBubbleMenu(botID, "open-bot")}
        >
          <ArrowUpRight />
        </IconButton>
        <IconButton
          label="Close"
          onClick={() => void HideBotOverlayChat(botID)}
        >
          <X />
        </IconButton>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 select-text space-y-2.5 overflow-y-auto px-3 py-3"
        onScroll={(e) => {
          const el = e.currentTarget;
          reading.scrolled();
          following.current = el.scrollHeight - el.scrollTop - el.clientHeight < FOLLOW_PX;
          syncUnreadBelow();
        }}
        onClickCapture={openLinkOutside}
      >
        {messages.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            {snap?.purpose || "Message this bot without opening the main window."}
          </p>
        ) : null}
        {messages.length > visibleItems.length ? (
          <button
            type="button"
            className="mx-auto block text-meta text-muted-foreground hover:text-foreground"
            onClick={() => void PickBotBubbleMenu(botID, "open-bot")}
          >
            Earlier messages are in Qterm
          </button>
        ) : null}
        {visibleItems.map((item) => {
          const replyAt = turnSummaries.get(item.id)?.at;
          return (
            <Fragment key={item.id}>
              {item.id === reading.newFrom ? <BotNewLine /> : null}
              <div>
                <ChatItemView
                  item={item}
                  botReply
                  warned={repeatedWarnings.has(item.id)}
                  disabled={false}
                  onPermission={(itemId, approved) => {
                    void ChatRespondPermission(sessionId, itemId, approved).catch((e) =>
                      toast.error(String((e as { message?: string })?.message || e || "Failed"))
                    );
                  }}
                  onRecovery={(itemId, action) => {
                    void ChatRespondRecovery(sessionId, itemId, action).catch((e) =>
                      toast.error(String((e as { message?: string })?.message || e || "Failed"))
                    );
                  }}
                  onForm={(itemId, approved) => {
                    void ChatRespondForm(sessionId, itemId, approved).catch((e) =>
                      toast.error(String((e as { message?: string })?.message || e || "Failed"))
                    );
                  }}
                  onRunShell={async (command) => {
                    try {
                      await ChatRunShell(sessionId, command);
                    } catch (e) {
                      toast.error(String((e as { message?: string })?.message || e || "Could not run command"));
                    }
                  }}
                />
                {replyAt !== undefined ? (
                  <div
                    className="mt-1 px-0.5 text-meta tabular-nums text-muted-foreground/75"
                    title={formatDateTime(replyAt)}
                  >
                    {formatMessageTime(replyAt)}
                  </div>
                ) : null}
              </div>
            </Fragment>
          );
        })}
        {nextStep ? (
          <ChatNextStepCard
            item={nextStep}
            onPick={(answer) => {
              following.current = true;
              void ChatSteer(sessionId, answer, []).catch((e) =>
                toast.error(String((e as { message?: string })?.message || e || "Could not send message"))
              );
            }}
            onDismiss={dismissNextStep}
          />
        ) : null}
        {state.error ? <p className="text-xs text-destructive">{state.error}</p> : null}
        {/* With its steps out of sight, this is what says it is at work. */}
        {state.working && approvals.length === 0 ? (
          <p className="text-xs text-muted-foreground motion-safe:animate-pulse">Working…</p>
        ) : null}
      </div>

      {dockedPlan ? (
        <div className="shrink-0 px-2 pb-1.5">
          <ChatPlanCard
            key={dockedPlan.item.id}
            item={dockedPlan.item}
            steps={dockedPlan.steps}
            docked
          />
        </div>
      ) : null}

      {approvals.length > 0 ? (
        <div className="shrink-0 space-y-1.5 px-2 pb-1">
          <ApprovalKeysContext.Provider value={approvalKeys}>
            {approvals.map((approval) => (
              <ChatApprovalBanner
                key={approval.id}
                floating
                approval={approval}
                sessionId={sessionId}
                onRespond={async (resp: ChatApprovalResponse) => {
                  try {
                    await ChatRespondApproval(sessionId, approval.id, resp);
                  } catch (e) {
                    toast.error(
                      String((e as { message?: string })?.message || e || "Could not answer approval")
                    );
                  }
                  dismissApproval(approval.id);
                }}
              />
            ))}
          </ApprovalKeysContext.Provider>
        </div>
      ) : null}

      {(state.queued?.length ?? 0) > 0 ? (
        <div className="shrink-0 border-t border-border/50 px-3 py-1 text-meta text-muted-foreground">
          {state.queued!.length} {state.queued!.length === 1 ? "message" : "messages"} queued
        </div>
      ) : null}

      <div
        ref={boxRef}
        onKeyDownCapture={onBoxKey}
        className="relative shrink-0 border-t border-border/60 p-2"
      >
        {reading.unread > 0 && unreadBelow ? (
          <BotUnreadJumpPill
            count={reading.unread}
            onClick={jumpToNew}
            className="absolute -top-9 left-1/2 z-10 -translate-x-1/2"
          />
        ) : null}
        {menu.popup}
        {dictating && dictation.phase !== "idle" ? (
          <DictationView phase={dictation.phase} text={dictation.text} before={draft} className="pb-1" />
        ) : null}
        <div className="flex items-end gap-1.5">
          <div className={cn("flex min-w-0 flex-1", dictating && "sr-only")}>
            <PromptInput
              {...menu.inputProps}
              ref={inputRef}
              autoFocus
              value={draft}
              onChange={(next, field) => {
                setDraft(next);
                menu.track(field);
              }}
              onSelect={menu.track}
              onKeyDown={(e) => {
                if (menu.handleKey(e)) return;
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void sendDraft();
                }
              }}
              ariaLabel={`Message ${snap?.name || "bot"}`}
              placeholder={`Message ${snap?.name || "bot"}…`}
              className="max-h-28 px-1 py-1 text-sm leading-snug text-foreground"
            />
          </div>
          <DictateButton inputRef={elementRef} className="ml-auto" />
          {state.working ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-7 shrink-0 rounded-full"
              onClick={() => void ChatInterrupt(sessionId)}
              aria-label="Stop"
              title="Stop"
            >
              <Square className="size-3" />
            </Button>
          ) : null}
          <Button
            type="button"
            size="icon"
            className="size-7 shrink-0 rounded-full"
            disabled={!draft.trim() || sending}
            onClick={() => void sendDraft()}
            aria-label="Send"
            title="Send"
          >
            <ArrowUp className="size-3.5" />
          </Button>
        </div>
      </div>
      </div>
      {/* Resized from the bottom corner away from the face. */}
      <BotChatResizeGrip botID={botID} corner={anchor.side === "left" ? "right" : "left"} />
      {/* Anchor arrow pointing toward the floating bot face. */}
      <span
        aria-hidden
        className={
          anchor.side === "left"
            ? "pointer-events-none absolute left-[11px] z-10 size-2.5 rotate-45 border-b border-l border-border bg-popover"
            : "pointer-events-none absolute right-[11px] z-10 size-2.5 rotate-45 border-r border-t border-border bg-popover"
        }
        style={{ top: `${Math.max(30, anchor.arrowY - 5)}px` }}
      />
    </div>
  );
}
