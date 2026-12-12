import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import { toast } from "sonner";
import {
  ChatAnswerApproval,
  ChatInterrupt,
  ChatRespondForm,
  ChatRespondPermission,
  ChatRespondRecovery,
  ChatRetry,
  ChatRunShell,
  ChatSend,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ChatApprovalBanner } from "@/features/chat/ChatApprovalBanner";
import { ChatComposer } from "@/features/chat/ChatComposer";
import { ChatItemView } from "@/features/chat/ChatItemView";
import { ChatPlanCard } from "@/features/chat/ChatPlanCard";
import { findDockedPlan } from "@/features/chat/planSteps";
import { useChatSession } from "@/features/chat/useChatSession";
import { Button } from "@/components/ui/button";
import { BotFace } from "@/features/bots/BotFace";
import { deriveBotPose } from "@/features/bots/botPose";
import { useExtensionRuntime } from "@/features/extensions/useExtensionRuntime";
import { GetBotOverlay, HideBotOverlayChat } from "./botOverlayApi";
import { snapshotFaceBot } from "./snapshotFaceBot";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlaySnapshot } from "./types";
import { useBotSessionAnim } from "./useBotSessionAnim";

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
  const bottomRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    if (!botID) {
      setSnap(null);
      return;
    }
    try {
      setSnap(await GetBotOverlay(botID));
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
  const { state, commands, approvals, dismissApproval } = useChatSession(sessionId);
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
    <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-border/50 bg-background/95 text-foreground shadow-xl backdrop-blur-md">
      <div className="flex shrink-0 items-center gap-2 border-b border-border/40 px-3 py-2">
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
          <div className="truncate text-[13px] font-medium leading-tight">{snap?.name || "Bot"}</div>
          {snap?.purpose ? (
            <div className="truncate text-[11px] text-muted-foreground">{snap.purpose}</div>
          ) : null}
        </div>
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
              onAnswer={async (decision, answers) => {
                try {
                  await ChatAnswerApproval(sessionId, approval.id, decision, answers ?? {});
                  dismissApproval(approval.id);
                } catch (e) {
                  toast.error(
                    String((e as { message?: string })?.message || e || "Could not answer approval")
                  );
                }
              }}
            />
          ))}
        </div>
      ) : null}

      <div className="shrink-0">
        <ChatComposer
          working={state.working}
          canRetry={state.canRetry}
          suggestion={state.suggestion}
          activity={state.activity}
          commands={commands}
          onSend={(text) => ChatSend(sessionId, text, [])}
          onInterrupt={() => void ChatInterrupt(sessionId)}
          onRetry={() => void ChatRetry(sessionId)}
        />
      </div>
    </div>
  );
}
