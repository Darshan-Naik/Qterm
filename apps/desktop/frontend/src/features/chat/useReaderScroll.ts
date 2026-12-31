import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { FOLLOW_THRESHOLD_PX, keepsFollowing } from "./followScroll";
import type { ChatItem } from "./types";
import { useReaderInput } from "./useReaderInput";

/** Rows carry this with their timeline key, so a reader's spot can be found again. */
export const ENTRY_ATTR = "data-chat-entry";

/**
 * Where a reader who scrolled up was: the first row in view and how far it sat from
 * the top, and the last item there was when they left the end.
 */
type ReaderSpot = { anchor: string; offset: number; mountTail: number; leftAt?: string };

/** Longer than a fold takes to open or shut. */
const FOLD_SETTLE_MS = 500;

// Per session, for the life of the window. A session missing here is followed at the bottom.
const readerSpots = new Map<string, ReaderSpot>();

function firstVisibleEntry(scroller: HTMLElement): { anchor: string; offset: number } | null {
  const rows = scroller.querySelectorAll<HTMLElement>(`[${ENTRY_ATTR}]`);
  if (rows.length === 0) return null;
  const top = scroller.getBoundingClientRect().top;
  // Rows are in order, so the first one whose bottom is below the top edge is found by halving.
  let lo = 0;
  let hi = rows.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (rows[mid].getBoundingClientRect().bottom <= top) lo = mid + 1;
    else hi = mid;
  }
  const row = rows[lo];
  const anchor = row.getAttribute(ENTRY_ATTR);
  return anchor ? { anchor, offset: row.getBoundingClientRect().top - top } : null;
}

export function findEntry(scroller: HTMLElement, anchor: string): HTMLElement | null {
  return scroller.querySelector<HTMLElement>(`[${ENTRY_ATTR}="${CSS.escape(anchor)}"]`);
}

/** The item id a timeline key starts from ("steps-<id>" or the id itself). */
function anchorItemId(anchor: string): string {
  return anchor.startsWith("steps-") ? anchor.slice(6) : anchor;
}

/**
 * The reader's place in a chat. At the bottom it follows new output; scrolled
 * up, it is remembered per session (the first row in view, not a pixel offset,
 * so it survives rows above re-measuring) and put back when the session is
 * shown again or the panel comes back from hidden or is resized. Reading the
 * spot is a few rect reads per scroll event; only crossing the follow line
 * touches React state.
 */
export function useReaderScroll({
  sessionId,
  scrollRef,
  contentRef,
  items,
  loaded,
  mountTail,
  setMountTail,
  defaultMountTail,
  entriesVersion,
  listShown,
}: {
  sessionId: string;
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  items: ChatItem[];
  loaded: boolean;
  mountTail: number;
  setMountTail: (n: number) => void;
  defaultMountTail: number;
  /** Changes whenever the rendered rows do, to retry a restore waiting on them. */
  entriesVersion: unknown;
  /** Whether `contentRef` is on the page (not the loading or empty state). */
  listShown: boolean;
}) {
  const [pinnedToBottom, setPinnedState] = useState(() => !readerSpots.has(sessionId));
  const followRef = useRef(pinnedToBottom);
  const sessionRef = useRef(sessionId);
  const mountTailRef = useRef(mountTail);
  mountTailRef.current = mountTail;
  // A spot waiting for its row to be on the page.
  const pendingRef = useRef<ReaderSpot | null>(null);
  const hiddenRef = useRef(false);
  const sizeRef = useRef({ w: 0, h: 0 });
  const lastTopRef = useRef(0);
  const byReader = useReaderInput(scrollRef);
  const lastIdRef = useRef<string | undefined>(undefined);
  lastIdRef.current = items[items.length - 1]?.id;
  // The end is out of view with the reader not following, and what came last
  // before that: what they are told they missed is what came after it.
  const [away, setAway] = useState(false);
  const [leftAt, setLeftAt] = useState<string | undefined>(undefined);
  // Until when a scroll near the bottom isn't the reader coming back to it: a fold
  // they opened is still moving, and the page scrolls by itself as it does.
  const foldUntilRef = useRef(0);
  const foldTimerRef = useRef(0);
  useEffect(() => () => window.clearTimeout(foldTimerRef.current), []);

  const setFollow = useCallback((follow: boolean) => {
    if (follow !== followRef.current) setLeftAt(follow ? undefined : lastIdRef.current);
    followRef.current = follow;
    setPinnedState(follow);
    if (follow) {
      setAway(false);
      readerSpots.delete(sessionRef.current);
      pendingRef.current = null;
    }
  }, []);

  // Asked on every scroll and whenever the conversation grows, so nothing arrives
  // below the fold unannounced.
  const syncAway = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0) return;
    setAway(!followRef.current && el.scrollHeight - el.scrollTop - el.clientHeight >= FOLLOW_THRESHOLD_PX);
  }, [scrollRef]);

  // Remembers the row the reader is on.
  const keepSpot = useCallback(() => {
    const entry = scrollRef.current && firstVisibleEntry(scrollRef.current);
    if (!entry) return;
    // Find mounts everything; the restore mounts back as far as it needs instead.
    const mounted = Number.isFinite(mountTailRef.current) ? mountTailRef.current : defaultMountTail;
    const before = readerSpots.get(sessionRef.current);
    readerSpots.set(sessionRef.current, {
      ...entry,
      mountTail: mounted,
      leftAt: before ? before.leftAt : lastIdRef.current,
    });
  }, [scrollRef, defaultMountTail]);

  // Opening a fold at the end mustn't push what was opened out of view, as following
  // the end would. They read on from there, and what arrives meanwhile is counted.
  const holdForFold = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setFollow(false);
    keepSpot();
    foldUntilRef.current = performance.now() + FOLD_SETTLE_MS;
    // The browser's own anchoring slips a fold opened at the very end by a line or two.
    el.style.overflowAnchor = "none";
    window.clearTimeout(foldTimerRef.current);
    foldTimerRef.current = window.setTimeout(() => {
      el.style.overflowAnchor = "";
    }, FOLD_SETTLE_MS);
  }, [scrollRef, setFollow, keepSpot]);

  // What is there now has been seen, though the reader is still away.
  const markSeen = useCallback(() => setLeftAt(lastIdRef.current), []);

  // Puts the anchor row back at its offset. False while it isn't on the page.
  const restore = useCallback(
    (spot: ReaderSpot): boolean => {
      const el = scrollRef.current;
      if (!el) return false;
      const row = findEntry(el, spot.anchor);
      if (!row) return false;
      const delta = row.getBoundingClientRect().top - el.getBoundingClientRect().top - spot.offset;
      if (Math.abs(delta) >= 1) el.scrollTop += delta;
      return true;
    },
    [scrollRef]
  );

  // Switching sessions: follow, or go back to where the reader was.
  useLayoutEffect(() => {
    sessionRef.current = sessionId;
    const spot = readerSpots.get(sessionId) ?? null;
    pendingRef.current = spot;
    followRef.current = !spot;
    setPinnedState(!spot);
    setLeftAt(spot?.leftAt);
    setAway(!!spot);
    setMountTail(spot ? Math.max(spot.mountTail, defaultMountTail) : defaultMountTail);
    if (!spot) {
      const el = scrollRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
    // Only a session change resets the place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // A spot whose row wasn't rendered yet (history still loading, or above the
  // mounted tail) is retried as rows arrive.
  useLayoutEffect(() => {
    const spot = pendingRef.current;
    // Until this session's history is in, the rows on the page may be the last one's.
    if (!spot || !loaded) return;
    if (restore(spot)) {
      pendingRef.current = null;
      return;
    }
    const at = items.findIndex((it) => it.id === anchorItemId(spot.anchor));
    const need = at >= 0 ? items.length - at + defaultMountTail / 2 : 0;
    if (need > mountTailRef.current) {
      setMountTail(need);
      return;
    }
    // Gone (rewound, say) or not shown: leave the reader where they are.
    pendingRef.current = null;
  }, [entriesVersion, items, loaded, restore, setMountTail, defaultMountTail]);

  // Shown again or resized: a follower stays at the bottom, a reader is put
  // back on their row. A hidden panel's scroll position isn't the reader's doing.
  useEffect(() => {
    const el = scrollRef.current;
    const content = contentRef.current;
    if (!el) return;
    const observer = new ResizeObserver(() => {
      if (el.clientHeight === 0) {
        hiddenRef.current = true;
        return;
      }
      const resized = el.clientWidth !== sizeRef.current.w || el.clientHeight !== sizeRef.current.h;
      sizeRef.current = { w: el.clientWidth, h: el.clientHeight };
      if (followRef.current) {
        el.scrollTop = el.scrollHeight;
        // Content that shrank (an approval card gone) takes the view up with
        // it. That isn't the reader moving.
        lastTopRef.current = el.scrollTop;
      } else if (hiddenRef.current || resized) {
        const spot = readerSpots.get(sessionRef.current);
        if (spot) restore(spot);
      }
      hiddenRef.current = false;
      // Grown while the reader isn't following: the end may have left the view without a scroll.
      if (!followRef.current) syncAway();
    });
    observer.observe(el);
    if (content) observer.observe(content);
    return () => observer.disconnect();
    // The list replaces the loading and empty states, so it is observed once shown.
  }, [scrollRef, contentRef, restore, listShown, syncAway]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0 || hiddenRef.current) return;
    // Still putting the reader back: this scroll is ours.
    if (pendingRef.current) return;
    const at = {
      top: el.scrollTop,
      before: lastTopRef.current,
      fromBottom: el.scrollHeight - el.scrollTop - el.clientHeight,
      byReader: byReader(),
    };
    const follow = keepsFollowing(at, followRef.current) && performance.now() >= foldUntilRef.current;
    // The page moved itself and its size is as it was, so nothing else puts it back.
    if (follow && at.fromBottom > 1 && !at.byReader) el.scrollTop = el.scrollHeight;
    lastTopRef.current = el.scrollTop;
    if (follow !== followRef.current) setFollow(follow);
    if (follow) return;
    keepSpot();
    syncAway();
  }, [scrollRef, byReader, setFollow, keepSpot, syncAway]);

  return { pinnedToBottom, away, leftAt, setFollow, holdForFold, markSeen, handleScroll };
}
