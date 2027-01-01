import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { GLIDE_PX } from "@/lib/glideScroll";
import { readMotionLevel } from "@/lib/motion";
import { FOLLOW_THRESHOLD_PX, keepsFollowing } from "./followScroll";
import type { ChatItem } from "./types";
import { useReaderInput } from "./useReaderInput";

/** Rows carry this with their timeline key, so a reader's spot can be found again. */
export const ENTRY_ATTR = "data-chat-entry";

/**
 * Where a reader who scrolled up was: the first row in view and how far it sat from
 * the top, and the last item there was when they left the end.
 */
type ReaderSpot = { anchor: string; offset: number; leftAt?: string };

/** Longer than a fold takes to open or shut. */
const FOLD_SETTLE_MS = 500;
/** How long a smooth jump to the bottom may take before snapping is allowed again. */
const GLIDE_BOTTOM_MS = 500;
/** Defer anchor DOM reads while the user is actively scrolling. */
const KEEP_SPOT_MS = 120;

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

/**
 * The reader's place in a chat. At the bottom it follows new output; scrolled
 * up, it is remembered per session (the first row in view, not a pixel offset,
 * so it survives rows above re-measuring) and put back when the session is
 * shown again or the panel comes back from hidden or is resized. Anchor reads
 * are deferred off the hot scroll path; only crossing the follow line touches
 * React state.
 */
export function useReaderScroll({
  sessionId,
  scrollRef,
  contentRef,
  items,
  loaded,
  scrollToAnchor,
  entriesVersion,
  listShown,
}: {
  sessionId: string;
  scrollRef: RefObject<HTMLDivElement | null>;
  contentRef: RefObject<HTMLDivElement | null>;
  items: ChatItem[];
  loaded: boolean;
  /** Brings a virtualized anchor row into view so its exact offset can be restored. */
  scrollToAnchor: (anchor: string) => boolean;
  /** Changes whenever the rendered rows do, to retry a restore waiting on them. */
  entriesVersion: unknown;
  /** Whether `contentRef` is on the page (not the loading or empty state). */
  listShown: boolean;
}) {
  const [pinnedToBottom, setPinnedState] = useState(() => !readerSpots.has(sessionId));
  const followRef = useRef(pinnedToBottom);
  const sessionRef = useRef(sessionId);
  // A spot waiting for its row to be on the page.
  const pendingRef = useRef<ReaderSpot | null>(null);
  const triedAnchorRef = useRef<string | null>(null);
  const restoreFrameRef = useRef(0);
  const bottomFrameRef = useRef(0);
  const settlingUntilRef = useRef(0);
  const keepSpotTimerRef = useRef(0);

  const cancelRestoreFrame = useCallback(() => {
    if (restoreFrameRef.current) {
      cancelAnimationFrame(restoreFrameRef.current);
      restoreFrameRef.current = 0;
    }
  }, []);
  const cancelBottomFrame = useCallback(() => {
    if (bottomFrameRef.current) {
      cancelAnimationFrame(bottomFrameRef.current);
      bottomFrameRef.current = 0;
    }
  }, []);
  const cancelKeepSpot = useCallback(() => {
    if (keepSpotTimerRef.current) {
      window.clearTimeout(keepSpotTimerRef.current);
      keepSpotTimerRef.current = 0;
    }
  }, []);

  useEffect(
    () => () => {
      cancelRestoreFrame();
      cancelBottomFrame();
      cancelKeepSpot();
    },
    [cancelRestoreFrame, cancelBottomFrame, cancelKeepSpot]
  );

  const hiddenRef = useRef(false);
  const sizeRef = useRef({ w: 0, h: 0 });
  const lastTopRef = useRef(0);
  const lastHeightRef = useRef(0);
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

  const setFollow = useCallback(
    (follow: boolean) => {
      if (follow !== followRef.current) setLeftAt(follow ? undefined : lastIdRef.current);
      followRef.current = follow;
      setPinnedState(follow);
      if (follow) {
        setAway(false);
        readerSpots.delete(sessionRef.current);
        pendingRef.current = null;
        triedAnchorRef.current = null;
        cancelRestoreFrame();
        cancelKeepSpot();
      } else {
        settlingUntilRef.current = 0;
        cancelBottomFrame();
      }
    },
    [cancelRestoreFrame, cancelKeepSpot, cancelBottomFrame]
  );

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
    const before = readerSpots.get(sessionRef.current);
    readerSpots.set(sessionRef.current, {
      ...entry,
      leftAt: before ? before.leftAt : lastIdRef.current,
    });
  }, [scrollRef]);

  // Defer DOM anchor lookups while the user is actively scrolling.
  const scheduleKeepSpot = useCallback(() => {
    cancelKeepSpot();
    keepSpotTimerRef.current = window.setTimeout(() => {
      keepSpotTimerRef.current = 0;
      if (!followRef.current) keepSpot();
    }, KEEP_SPOT_MS);
  }, [cancelKeepSpot, keepSpot]);

  /**
   * Scrolls `scrollRef` all the way to its true bottom (past bottom padding).
   * When smooth and far away across unmeasured virtualized rows, jumps near the
   * end first so the tail mounts and measures, then glides to the final bottom.
   */
  const scrollToBottom = useCallback(
    (smooth = false) => {
      setFollow(true);
      const el = scrollRef.current;
      if (!el) return;

      // If a smooth glide to the bottom is already running and a streaming tick
      // asks to stay pinned, keep gliding to the new bottom instead of aborting it.
      if (!smooth && performance.now() < settlingUntilRef.current) {
        if (el.scrollHeight !== lastHeightRef.current) {
          el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
          lastHeightRef.current = el.scrollHeight;
        }
        return;
      }

      cancelBottomFrame();
      const wantSmooth = smooth && readMotionLevel() === "full";
      if (wantSmooth) {
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        if (dist <= 1) {
          settlingUntilRef.current = 0;
          lastTopRef.current = el.scrollTop;
          lastHeightRef.current = el.scrollHeight;
          return;
        }
        if (dist > GLIDE_PX * 2) {
          el.scrollTop = Math.max(0, el.scrollHeight - el.clientHeight - GLIDE_PX);
          lastTopRef.current = el.scrollTop;
          lastHeightRef.current = el.scrollHeight;
          settlingUntilRef.current = performance.now() + GLIDE_BOTTOM_MS;
          bottomFrameRef.current = requestAnimationFrame(() => {
            bottomFrameRef.current = 0;
            const scroller = scrollRef.current;
            if (!scroller || !followRef.current) return;
            settlingUntilRef.current = performance.now() + GLIDE_BOTTOM_MS;
            scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
            lastHeightRef.current = scroller.scrollHeight;
          });
          return;
        }
        settlingUntilRef.current = performance.now() + GLIDE_BOTTOM_MS;
        el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
        lastHeightRef.current = el.scrollHeight;
        return;
      }

      settlingUntilRef.current = 0;
      el.scrollTop = el.scrollHeight;
      lastTopRef.current = el.scrollTop;
      lastHeightRef.current = el.scrollHeight;
      // Settle one frame later in case newly mounted tail rows measured taller.
      bottomFrameRef.current = requestAnimationFrame(() => {
        bottomFrameRef.current = 0;
        const scroller = scrollRef.current;
        if (!scroller || !followRef.current) return;
        if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 1) {
          scroller.scrollTop = scroller.scrollHeight;
          lastTopRef.current = scroller.scrollTop;
          lastHeightRef.current = scroller.scrollHeight;
        }
      });
    },
    [scrollRef, setFollow, cancelBottomFrame]
  );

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
      lastTopRef.current = el.scrollTop;
      lastHeightRef.current = el.scrollHeight;
      return true;
    },
    [scrollRef]
  );

  // Brings a virtualized anchor into view, waits a frame for measurement, then finishes its pixel offset.
  const bringIntoView = useCallback(
    (spot: ReaderSpot): boolean => {
      if (triedAnchorRef.current === spot.anchor || !scrollToAnchor(spot.anchor)) return false;
      pendingRef.current = spot;
      triedAnchorRef.current = spot.anchor;
      cancelRestoreFrame();
      restoreFrameRef.current = requestAnimationFrame(() => {
        restoreFrameRef.current = 0;
        const cur = pendingRef.current;
        if (!cur) return;
        restore(cur);
        pendingRef.current = null;
        triedAnchorRef.current = null;
        syncAway();
      });
      return true;
    },
    [scrollToAnchor, cancelRestoreFrame, restore, syncAway]
  );

  // Switching sessions: follow, or go back to where the reader was.
  useLayoutEffect(() => {
    sessionRef.current = sessionId;
    const spot = readerSpots.get(sessionId) ?? null;
    pendingRef.current = spot;
    triedAnchorRef.current = null;
    settlingUntilRef.current = 0;
    cancelRestoreFrame();
    cancelBottomFrame();
    cancelKeepSpot();
    followRef.current = !spot;
    setPinnedState(!spot);
    setLeftAt(spot?.leftAt);
    setAway(!!spot);
    if (!spot) {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
        lastTopRef.current = el.scrollTop;
        lastHeightRef.current = el.scrollHeight;
      }
    }
    return () => {
      // Flush any deferred anchor read for the outgoing session before it unmounts.
      if (keepSpotTimerRef.current) {
        window.clearTimeout(keepSpotTimerRef.current);
        keepSpotTimerRef.current = 0;
        if (!followRef.current) keepSpot();
      }
    };
    // Only a session change resets the place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // A spot whose row wasn't rendered yet (history still loading, or outside the
  // virtualized window) is brought into view and settled once mounted.
  useLayoutEffect(() => {
    const spot = pendingRef.current;
    // Until this session's history is in, the rows on the page may be the last one's.
    if (!spot || !loaded) return;
    if (restore(spot)) {
      pendingRef.current = null;
      triedAnchorRef.current = null;
      syncAway();
      return;
    }
    if (bringIntoView(spot)) return;
    // Gone (rewound, say) or not shown: leave the reader where they are.
    pendingRef.current = null;
    triedAnchorRef.current = null;
  }, [entriesVersion, loaded, restore, bringIntoView, syncAway]);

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
        if (performance.now() < settlingUntilRef.current) {
          if (el.scrollHeight !== lastHeightRef.current) {
            el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
            lastHeightRef.current = el.scrollHeight;
          }
        } else {
          el.scrollTop = el.scrollHeight;
          // Content that shrank (an approval card gone) takes the view up with
          // it. That isn't the reader moving.
          lastTopRef.current = el.scrollTop;
          lastHeightRef.current = el.scrollHeight;
        }
      } else if (hiddenRef.current || resized) {
        const spot = readerSpots.get(sessionRef.current);
        if (spot && !restore(spot)) {
          triedAnchorRef.current = null;
          bringIntoView(spot);
        }
      }
      hiddenRef.current = false;
      // Grown while the reader isn't following: the end may have left the view without a scroll.
      if (!followRef.current) syncAway();
    });
    observer.observe(el);
    // border-box catches bottom padding changes (e.g. pb-6 <-> pb-14 when a doodle appears).
    if (content) observer.observe(content, { box: "border-box" });
    return () => observer.disconnect();
    // The list replaces the loading and empty states, so it is observed once shown.
  }, [scrollRef, contentRef, restore, bringIntoView, listShown, syncAway]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el || el.clientHeight === 0 || hiddenRef.current) return;
    // Still putting the reader back: this scroll is ours.
    if (pendingRef.current) return;
    const now = performance.now();
    const wasFollowing = followRef.current;
    const fromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const readerInput = byReader();
    // Any upward move by the reader cancels an in-flight glide to the bottom.
    if (readerInput && el.scrollTop < lastTopRef.current - 1) settlingUntilRef.current = 0;
    const settling = now < settlingUntilRef.current;
    const at = {
      top: el.scrollTop,
      before: lastTopRef.current,
      fromBottom,
      byReader: readerInput,
      resized: el.scrollHeight !== lastHeightRef.current,
    };
    const follow =
      (settling && !readerInput) ||
      (keepsFollowing(at, wasFollowing) && now >= foldUntilRef.current);
    // Only snap back when we were already pinned and the page nudged itself up.
    // Don't snap during a smooth glide or while the reader is coasting down into the bottom zone.
    if (wasFollowing && follow && fromBottom > 1 && !readerInput && !settling) {
      el.scrollTop = el.scrollHeight;
    }
    if (settling && fromBottom <= 1) settlingUntilRef.current = 0;
    lastTopRef.current = el.scrollTop;
    lastHeightRef.current = el.scrollHeight;
    if (follow !== followRef.current) setFollow(follow);
    if (follow) return;
    scheduleKeepSpot();
    setAway(fromBottom >= FOLLOW_THRESHOLD_PX);
  }, [scrollRef, byReader, setFollow, scheduleKeepSpot]);

  return { pinnedToBottom, away, leftAt, setFollow, scrollToBottom, holdForFold, markSeen, handleScroll };
}
