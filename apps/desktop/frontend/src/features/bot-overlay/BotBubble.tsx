import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { BotFace } from "./BotFace";
import {
  GetBotOverlay,
  HideBotOverlayChat,
  MoveBotBubble,
  OpenBotOverlayChat,
  SaveBotBubblePosition,
} from "./botOverlayApi";
import type { BotOverlaySnapshot } from "./types";

function botIdFromQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("bot") || "";
}

/** Floating always-on-top face. Drag to move; click to open chat. */
export function BotBubble() {
  const botID = botIdFromQuery();
  const [snap, setSnap] = useState<BotOverlaySnapshot | null>(null);
  const drag = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
    frame: number;
  } | null>(null);
  const pos = useRef({ x: 0, y: 0 });
  const chatOpen = useRef(false);

  const refresh = useCallback(async () => {
    if (!botID) return;
    try {
      const next = await GetBotOverlay(botID);
      setSnap(next);
      pos.current = { x: next.bubbleX, y: next.bubbleY };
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
        if (id === botID) chatOpen.current = true;
      }),
      EventsOn("bot-overlay:chat-hidden", (id: string) => {
        if (!id || id === botID) chatOpen.current = false;
      }),
      EventsOn("bot-overlay:synced", () => void refresh()),
    ];
    return () => offs.forEach((off) => off?.());
  }, [botID, refresh]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && chatOpen.current) {
        e.preventDefault();
        chatOpen.current = false;
        void HideBotOverlayChat(botID);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [botID]);

  if (!botID) {
    return <div className="size-full bg-transparent" />;
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      pointerId: e.pointerId,
      startX: e.screenX,
      startY: e.screenY,
      originX: pos.current.x,
      originY: pos.current.y,
      moved: false,
      frame: 0,
    };
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dx = e.screenX - d.startX;
    const dy = e.screenY - d.startY;
    if (!d.moved && dx * dx + dy * dy < 16) return;
    d.moved = true;
    const x = d.originX + dx;
    const y = d.originY + dy;
    pos.current = { x, y };
    cancelAnimationFrame(d.frame);
    d.frame = requestAnimationFrame(() => {
      void MoveBotBubble(botID, x, y);
    });
  };

  const onPointerUp = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    cancelAnimationFrame(d.frame);
    drag.current = null;
    if (d.moved) {
      void SaveBotBubblePosition(botID, pos.current.x, pos.current.y);
      return;
    }
    if (chatOpen.current) {
      chatOpen.current = false;
      void HideBotOverlayChat(botID);
      return;
    }
    chatOpen.current = true;
    void OpenBotOverlayChat(botID);
  };

  return (
    <div className="flex size-full items-center justify-center bg-transparent">
      <button
        type="button"
        className="cursor-grab rounded-full outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-white/40"
        aria-label={snap?.name ? `${snap.name} bot` : "Bot"}
        title={snap?.name || "Bot"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <BotFace
          color={snap?.color || "#5B8DEF"}
          mood={snap?.mood}
          needsYou={snap?.needsYou}
          liveJobs={snap?.liveJobs}
          size={56}
        />
      </button>
    </div>
  );
}
