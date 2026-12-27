import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { keepsFollowing } from "./followScroll";
import type { ChatItem } from "./types";
import { useReaderInput } from "./useReaderInput";

/** Rows carry this with their timeline key, so a reader's spot can be found again. */
export const ENTRY_ATTR = "data-chat-entry";

/** Where a reader who scrolled up was: the first row in view and how far it sat from the top. */
type ReaderSpot = { anchor: string; offset: number; mountTail: number };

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

  const setFollow = useCallback((follow: boolean) => {
    followRef.current = follow;
    setPinnedState(follow);
    if (follow) {
      readerSpots.delete(sessionRef.current);
      pendingRef.current = null;
    }
  }, []);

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
    });
    observer.observe(el);
    if (content) observer.observe(content);
    return () => observer.disconnect();
    // The list replaces the loading and empty states, so it is observed once shown.
  }, [scrollRef, contentRef, restore, listShown]);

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
    const follow = keepsFollowing(at, followRef.current);
    // The page moved itself and its size is as it was, so nothing else puts it back.
    if (follow && at.fromBottom > 1 && !at.byReader) el.scrollTop = el.scrollHeight;
    lastTopRef.current = el.scrollTop;
    if (follow !== followRef.current) {
      followRef.current = follow;
      setPinnedState(follow);
    }
    if (follow) {
      readerSpots.delete(sessionRef.current);
      return;
    }
    const entry = firstVisibleEntry(el);
    if (!entry) return;
    // Find mounts everything; the restore mounts back as far as it needs instead.
    const mounted = Number.isFinite(mountTailRef.current) ? mountTailRef.current : defaultMountTail;
    readerSpots.set(sessionRef.current, { ...entry, mountTail: mounted });
  }, [scrollRef, defaultMountTail, byReader]);

  return { pinnedToBottom, setFollow, handleScroll };
}
