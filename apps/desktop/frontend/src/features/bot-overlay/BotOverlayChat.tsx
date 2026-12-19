import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, ArrowUpRight, Loader2, Square, X } from "lucide-react";
import { toast } from "sonner";
import {
  ChatInterrupt,
  ChatRespondApproval,
  ChatRespondForm,
  ChatRespondPermission,
  ChatRespondRecovery,
  ChatRunShell,
  ChatSend,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ChatApprovalBanner } from "@/features/chat/ChatApprovalBanner";
import { ChatItemView } from "@/features/chat/ChatItemView";
import { ChatPlanCard } from "@/features/chat/ChatPlanCard";
import { findDockedPlan } from "@/features/chat/planSteps";
import type { ChatApprovalResponse } from "@/features/chat/types";
import { useChatSession } from "@/features/chat/useChatSession";
import { Button } from "@/components/ui/button";
import { BotFace } from "@/features/bots/BotFace";
import { deriveBotPose } from "@/features/bots/botPose";
import { useExtensionRuntime } from "@/features/extensions/useExtensionRuntime";
import { GetBotOverlay, HideBotOverlayChat, PickBotBubbleMenu } from "./botOverlayApi";
import { snapshotFaceBot } from "./snapshotFaceBot";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlayChatAnchor, BotOverlaySnapshot } from "./types";
import { useBotSessionAnim } from "./useBotSessionAnim";
import { BotChatResizeGrip } from "./BotChatResizeGrip";

function botIdFromQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("bot") || "";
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
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(112, Math.max(28, el.scrollHeight))}px`;
  }, [draft]);

  const sendDraft = async () => {
    const text = draft.trim();
    if (!text || !snap?.sessionId || sending) return;
    setDraft("");
    setSending(true);
    try {
      await ChatSend(snap.sessionId, text, []);
    } catch (e) {
      setDraft(text);
      toast.error(String((e as { message?: string })?.message || e || "Could not send message"));
    } finally {
      setSending(false);
    }
  };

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
      if (e.key === "Escape") {
        e.preventDefault();
        void HideBotOverlayChat(botID);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [botID]);

  const sessionId = snap?.sessionId || "";
  const anim = useBotSessionAnim(sessionId);
  const { state, approvals, dismissApproval } = useChatSession(sessionId);
  const dockedPlan = useMemo(() => findDockedPlan(state.items), [state.items]);
  const visibleItems = useMemo(
    () => (dockedPlan ? state.items.filter((i) => i.id !== dockedPlan.item.id) : state.items),
    [state.items, dockedPlan]
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [state.items.length, state.working, state.activity, approvals.length, dockedPlan?.steps.length]);

  if (snap === undefined) {
    return (
      <div className="flex h-full items-center justify-center gap-2 bg-transparent p-3 text-[12.5px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        Loading…
      </div>
    );
  }

  if (!botID || !sessionId) {
    return (
      <div className="flex h-full items-center justify-center bg-transparent p-3 text-[12.5px] text-muted-foreground">
        Bot unavailable
      </div>
    );
  }

  return (
    <div className="relative h-full bg-transparent p-4">
      <div className="relative flex h-full flex-col overflow-hidden rounded-xl border border-border bg-popover text-foreground shadow-[0_6px_16px_rgba(0,0,0,0.28),0_2px_6px_rgba(0,0,0,0.16)] ring-1 ring-white/[0.04]">
        <div className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2">
        <BotFace
          bot={snapshotFaceBot(snap)}
          pose={deriveBotPose({
            session: anim,
            liveJobs: snap?.liveJobs ?? 0,
            needsYou: !!snap?.needsYou,
          })}
          size={28}
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[13px] font-medium leading-tight">{snap?.name || "Bot"}</span>
            {(snap?.needsYouJobs ?? 0) > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color:var(--color-status-waiting)]/15 px-1.5 py-px text-[10px] font-medium text-[color:var(--color-status-waiting)]">
                <span className="size-1.5 rounded-full bg-[color:var(--color-status-waiting)]" />
                {snap!.needsYouJobs} needs you
              </span>
            ) : (snap?.liveJobs ?? 0) > 0 ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color:var(--color-status-running)]/15 px-1.5 py-px text-[10px] font-medium text-[color:var(--color-status-running)]">
                <span className="size-1.5 animate-pulse rounded-full bg-[color:var(--color-status-running)]" />
                {snap!.liveJobs} running
              </span>
            ) : null}
          </div>
          {snap?.purpose ? (
            <div className="truncate text-[11px] text-muted-foreground">{snap.purpose}</div>
          ) : null}
        </div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 shrink-0 gap-1 px-2 text-[11px] text-muted-foreground hover:text-foreground"
          title="Open in Qterm"
          onClick={() => void PickBotBubbleMenu(botID, "open-bot")}
        >
          <span>Open in Qterm</span>
          <ArrowUpRight className="size-3" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          aria-label="Close"
          onClick={() => void HideBotOverlayChat(botID)}
        >
          <X className="size-3.5" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-3">
        {state.items.length === 0 ? (
          <p className="text-[12.5px] text-muted-foreground">
            Message this bot without opening the main window.
          </p>
        ) : null}
        {visibleItems.map((item) => (
          <ChatItemView
            key={item.id}
            item={item}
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
        ))}
        {state.error ? <p className="text-[12px] text-destructive">{state.error}</p> : null}
        <div ref={bottomRef} />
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
          {approvals.map((approval) => (
            <ChatApprovalBanner
              key={approval.id}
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
        </div>
      ) : null}

      <div className="shrink-0 border-t border-border/60 p-2">
        <div className="flex items-end gap-1.5">
          <textarea
            ref={inputRef}
            autoFocus
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void sendDraft();
              }
            }}
            placeholder={`Message ${snap?.name || "bot"}…`}
            className="max-h-28 min-h-7 w-full resize-none bg-transparent px-1 py-1 text-[13px] leading-snug text-foreground outline-none placeholder:text-muted-foreground/70"
          />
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
