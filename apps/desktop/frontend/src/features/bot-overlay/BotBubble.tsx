import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { BotFace } from "@/features/bots/BotFace";
import { deriveBotPose } from "@/features/bots/botPose";
import { useExtensionRuntime } from "@/features/extensions/useExtensionRuntime";
import {
  EndBotBubbleDrag,
  GetBotOverlay,
  HideBotNote,
  HideBotOverlayChat,
  MoveBotBubble,
  SaveBotBubblePosition,
  ShowBotNote,
  StartBotBubbleDrag,
  ToggleBotOverlayChat,
} from "./botOverlayApi";
import { snapshotFaceBot } from "./snapshotFaceBot";
import { useTransparentWindow } from "./useTransparentWindow";
import type { BotOverlaySnapshot } from "./types";
import { useBotSessionAnim } from "./useBotSessionAnim";

function botIdFromQuery(): string {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("bot") || "";
}

/**
 * Floating always-on-top face. No disc: the character is the bubble, with a
 * soft shadow to read over whatever is underneath. Drag to move, click to
 * open chat, right-click for the menu.
 */
export function BotBubble() {
  const botID = botIdFromQuery();
  useExtensionRuntime();
  useTransparentWindow();
  const [snap, setSnap] = useState<BotOverlaySnapshot | null>(null);
  const [hovered, setHovered] = useState(false);
  const [chatShown, setChatShown] = useState(false);
  // A reply finished that the chat popover hasn't shown yet.
  const [unread, setUnread] = useState(false);
  const dismissedNote = useRef<string | null>(null);
  const shownNote = useRef<string | null>(null);
  const [noteTick, setNoteTick] = useState(0);
  const drag = useRef<{
    pointerId: number;
    native: boolean;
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
        if (id !== botID) return;
        chatOpen.current = true;
        setChatShown(true);
        setUnread(false);
      }),
      EventsOn("bot-overlay:chat-hidden", (id: string) => {
        if (id && id !== botID) return;
        chatOpen.current = false;
        setChatShown(false);
      }),
      EventsOn("bot-overlay:synced", () => void refresh()),
      EventsOn("bot-note:dismissed", (ev: { botId?: string; key?: string } | null) => {
        if (ev?.botId !== botID) return;
        dismissedNote.current = ev.key || null;
        shownNote.current = null;
        setNoteTick((n) => n + 1);
      }),
      // Hiding the face hides its note too; showing it again re-offers the note.
      EventsOn("bot-overlay:bubble-shown", (id: string) => {
        if (id !== botID) return;
        shownNote.current = null;
        setNoteTick((n) => n + 1);
      }),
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

  const anim = useBotSessionAnim(snap?.sessionId || "", () => {
    if (!chatOpen.current) setUnread(true);
  });

  // The note beside the face: shown while a job waits on the user, unless
  // dismissed or the chat is already open.
  const noteKey = snap?.note?.key ?? null;
  useEffect(() => {
    if (!botID) return;
    const want = !!noteKey && noteKey !== dismissedNote.current && !chatShown;
    if (want && shownNote.current !== noteKey) {
      shownNote.current = noteKey;
      void ShowBotNote(botID).catch(() => undefined);
    } else if (!want && shownNote.current) {
      shownNote.current = null;
      void HideBotNote(botID).catch(() => undefined);
    }
  }, [botID, noteKey, chatShown, noteTick]);

  if (!botID) {
    return <div className="size-full bg-transparent" />;
  }

  const pose = deriveBotPose({
    session: anim,
    liveJobs: snap?.liveJobs ?? 0,
    needsYou: !!snap?.needsYou,
  });
  const needsYouJobs = snap?.needsYouJobs ?? 0;

  const onPointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const entry = {
      pointerId: e.pointerId,
      native: true,
      startX: e.screenX,
      startY: e.screenY,
      originX: pos.current.x,
      originY: pos.current.y,
      moved: false,
      frame: 0,
    };
    drag.current = entry;
    void StartBotBubbleDrag(botID)
      .then((ok) => {
        if (!ok && drag.current === entry) entry.native = false;
      })
      .catch(() => {
        if (drag.current === entry) entry.native = false;
      });
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.native || d.pointerId !== e.pointerId) return;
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

  const releaseDrag = async (e: ReactPointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    cancelAnimationFrame(d.frame);
    drag.current = null;
    if (d.native) {
      const moved = await EndBotBubbleDrag().catch(() => false);
      if (moved || cancelled) return;
      void ToggleBotOverlayChat(botID);
      return;
    }
    if (d.moved) {
      void SaveBotBubblePosition(botID, pos.current.x, pos.current.y);
      return;
    }
    if (cancelled) return;
    void ToggleBotOverlayChat(botID);
  };

  const onContextMenu = () => {
    if (drag.current) {
      cancelAnimationFrame(drag.current.frame);
      const wasNative = drag.current.native;
      drag.current = null;
      if (wasNative) void EndBotBubbleDrag();
    }
  };

  // A right-click opens the native menu named here, with this bot as its data.
  const menuStyle = {
    "--custom-contextmenu": "bot-bubble",
    "--custom-contextmenu-data": botID,
  } as CSSProperties;

  return (
    <div className="flex size-full select-none items-center justify-center bg-transparent">
      <button
        type="button"
        style={menuStyle}
        className="relative flex size-12 shrink-0 cursor-pointer items-center justify-center rounded-full bg-transparent outline-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.35)] transition-transform duration-150 hover:scale-110 active:scale-100"
        aria-label={snap?.name ? `${snap.name} bot` : "Bot"}
        title={snap?.name || "Bot"}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => void releaseDrag(e, false)}
        onPointerCancel={(e) => void releaseDrag(e, true)}
        onContextMenu={onContextMenu}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
      >
        <BotFace bot={snapshotFaceBot(snap)} pose={pose} followPointer={hovered} size={44} />
        {pose === "needs-you" ? (
          <span className="absolute right-0 top-0 flex h-4 min-w-4 items-center justify-center rounded-full bg-[color:var(--color-status-waiting)] px-1 text-[10px] font-semibold leading-none text-background">
            {needsYouJobs > 0 ? (needsYouJobs > 9 ? "9+" : needsYouJobs) : "!"}
          </span>
        ) : unread ? (
          <span className="absolute bottom-0.5 right-0.5 size-3 rounded-full bg-primary" />
        ) : null}
      </button>
    </div>
  );
}
