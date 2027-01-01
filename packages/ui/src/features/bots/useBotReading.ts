import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { MarkBotRead } from "../../../wailsjs/go/main/App";
import { botReplies } from "@/features/chat/botReplies";
import type { ChatItem } from "@/features/chat/types";

// Reading a bot's conversation, the same in the app and in the popover: it
// opens at the first reply the user hasn't seen, a line marks where those
// begin, and a reply counts as read once it has been on screen for a moment.
// How many are unread is the bot's own (kept by main).

// On screen this long, a reply has been seen rather than scrolled past. Also
// what lets the view settle where it opens before anything is counted.
const SEEN_AFTER_MS = 400;
// How long the view is held at the line while what is above it settles.
const SETTLE_MS = 300;
const LINE_MARGIN_PX = 16;

type BotReadingInput = {
  /** Null/undefined for a conversation that isn't a bot's: nothing here applies. */
  bot: { id: string; unread?: number } | null | undefined;
  items: readonly ChatItem[] | undefined;
  loaded: boolean;
  working: boolean;
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Whether the view stays at the newest message. */
  followRef: RefObject<boolean>;
  /** Called when opening holds the view at the New line instead of the bottom. */
  onHoldAtLine?: () => void;
  /** Scrolls a virtualized list so `itemId` mounts into the DOM. */
  scrollToItem?: (itemId: string) => void;
};

export type BotReading = {
  unread: number;
  /** The assistant item the "New replies" line goes above, if any. */
  newFrom: string | null;
  /** The conversation was just shown: go to the first unread reply. */
  opened: () => void;
  /** The user scrolled. */
  scrolled: () => void;
  /** The user sent something. */
  sent: () => void;
};

export function useBotReading({
  bot,
  items,
  loaded,
  working,
  scrollRef,
  followRef,
  onHoldAtLine,
  scrollToItem,
}: BotReadingInput): BotReading {
  const isBot = !!bot;
  const replies = useMemo(
    () => (isBot && items ? botReplies(items, working) : []),
    [isBot, items, working]
  );
  const count = bot?.unread ?? 0;
  const unread = Math.min(count, replies.length);
  const [newFrom, setNewFrom] = useState<string | null>(null);
  // Bumped by each opening; the jump waits for the conversation to be here.
  const [openings, setOpenings] = useState(1);
  const handledRef = useRef(0);
  const holdUntilRef = useRef(0);
  const onHoldRef = useRef(onHoldAtLine);
  onHoldRef.current = onHoldAtLine;
  const scrollToItemRef = useRef(scrollToItem);
  scrollToItemRef.current = scrollToItem;

  const latest = useRef({ bot, replies, unread, count, loaded });
  latest.current = { bot, replies, unread, count, loaded };

  // Reset when switching to a different bot (or off a bot).
  const botId = bot?.id ?? null;
  useEffect(() => {
    setNewFrom(null);
    handledRef.current = 0;
    setOpenings((n) => n + 1);
  }, [botId]);

  // ── Seen ────────────────────────────────────────────────────────────────
  const timerRef = useRef<number | null>(null);
  const markSeen = useCallback(() => {
    const el = scrollRef.current;
    const now = latest.current;
    if (!el || !now.bot || now.count === 0 || !now.loaded) return;
    if (!document.hasFocus() || el.clientHeight === 0) return;
    const view = el.getBoundingClientRect();
    let seen: string | null = null;
    for (const { itemId } of now.replies.slice(now.replies.length - now.unread)) {
      const node = el.querySelector(`[data-item-id="${CSS.escape(itemId)}"]`);
      if (!node) continue;
      const box = node.getBoundingClientRect();
      // All of it is above the bottom edge, or it is too long for that and
      // its start is well up the view.
      if (box.bottom > view.bottom + 4 && box.top > view.top + view.height / 3) break;
      seen = itemId;
    }
    // More unread than there are replies: the conversation was rewound or
    // started over, and main counts again from what is there.
    if (seen === null && now.count > now.replies.length) seen = "";
    if (seen !== null) void MarkBotRead(now.bot.id, seen).catch(() => undefined);
  }, [scrollRef]);

  const lookSoon = useCallback(() => {
    if (timerRef.current !== null) return;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      markSeen();
    }, SEEN_AFTER_MS);
  }, [markSeen]);

  useEffect(() => {
    if (count > 0) lookSoon();
  }, [count, replies, lookSoon]);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = null;
    },
    []
  );

  // ── The line ────────────────────────────────────────────────────────────
  const opened = useCallback(() => setOpenings((n) => n + 1), []);
  const firstUnread = unread > 0 ? (replies[replies.length - unread]?.firstId ?? null) : null;

  useLayoutEffect(() => {
    if (!isBot || !loaded || handledRef.current === openings) return;
    handledRef.current = openings;
    setNewFrom(firstUnread);
    if (!firstUnread) return;
    followRef.current = false;
    onHoldRef.current?.();
    holdUntilRef.current = Date.now() + SETTLE_MS;
  }, [isBot, loaded, openings, firstUnread, followRef]);

  // Held at the line until what is above it has its real height.
  useLayoutEffect(() => {
    if (!newFrom) return;
    let frame = 0;
    let nudged = false;
    const hold = () => {
      const el = scrollRef.current;
      if (!el || Date.now() > holdUntilRef.current) return;
      const line = el.querySelector("[data-new-line]");
      if (line) {
        el.scrollTop += line.getBoundingClientRect().top - el.getBoundingClientRect().top - LINE_MARGIN_PX;
      } else if (!nudged) {
        nudged = true;
        scrollToItemRef.current?.(newFrom);
      }
      frame = requestAnimationFrame(hold);
    };
    hold();
    return () => cancelAnimationFrame(frame);
  }, [newFrom, openings, scrollRef]);

  // A reply that comes in while the user is elsewhere, or reading further up,
  // starts the line; one they watch arrive needs none.
  const before = useRef(count);
  useEffect(() => {
    const had = before.current;
    before.current = count;
    if (had > 0 || count === 0 || !firstUnread) return;
    if (!document.hasFocus() || !followRef.current) setNewFrom(firstUnread);
  }, [count, firstUnread, followRef]);

  // Coming back to the window with the conversation still up, following along:
  // the same as opening it. Someone reading further up is left where they are.
  useEffect(() => {
    if (!isBot) return;
    const onFocus = () => {
      const el = scrollRef.current;
      if (el && el.clientHeight > 0 && latest.current.unread > 0 && followRef.current) opened();
      lookSoon();
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [isBot, scrollRef, followRef, opened, lookSoon]);

  const scrolled = useCallback(() => {
    if (latest.current.count > 0) lookSoon();
  }, [lookSoon]);

  const sent = useCallback(() => setNewFrom(null), []);

  return { unread, newFrom, opened, scrolled, sent };
}
