import { useCallback, useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import {
  ChatInterrupt,
  ChatRetry,
  ChatSend,
} from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ChatComposer } from "@/features/chat/ChatComposer";
import { ChatItemView } from "@/features/chat/ChatItemView";
import { useChatSession } from "@/features/chat/useChatSession";
import { Button } from "@/components/ui/button";
import { BotFace } from "./BotFace";
import { GetBotOverlay, HideBotOverlayChat } from "./botOverlayApi";
import type { BotOverlaySnapshot } from "./types";

function botIdFromQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("bot") || "";
}

/** Compact always-on-top chat popover for one standing bot. Quiet chrome. */
export function BotOverlayChat() {
  const botID = botIdFromQuery();
  const [snap, setSnap] = useState<BotOverlaySnapshot | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const refresh = useCallback(async () => {
    if (!botID) return;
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
  const { state } = useChatSession(sessionId);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [state.items.length, state.working, state.activity]);

  if (!botID || !sessionId) {
    return (
      <div className="flex min-h-full items-center justify-center bg-transparent p-3 text-[12.5px] text-muted-foreground">
        Bot unavailable
      </div>
    );
  }

  return (
    <div className="flex min-h-full flex-col overflow-hidden rounded-2xl border border-border/50 bg-background/95 text-foreground shadow-xl backdrop-blur-md">
      <div className="flex items-center gap-2 border-b border-border/40 px-3 py-2">
        <BotFace color={snap?.color || "#5B8DEF"} mood={snap?.mood} size={28} />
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
        {state.items.map((item) => (
          <ChatItemView key={item.id} item={item} disabled={false} />
        ))}
        {state.error ? <p className="text-[12px] text-destructive">{state.error}</p> : null}
        <div ref={bottomRef} />
      </div>

      <ChatComposer
        working={state.working}
        canRetry={state.canRetry}
        suggestion={state.suggestion}
        activity={state.activity}
        onSend={(text) => ChatSend(sessionId, text)}
        onInterrupt={() => void ChatInterrupt(sessionId)}
        onRetry={() => void ChatRetry(sessionId)}
      />
    </div>
  );
}
