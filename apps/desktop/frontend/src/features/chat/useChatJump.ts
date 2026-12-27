import { useEffect, useRef, type RefObject } from "react";
import { uiStore, useUI } from "@/store/ui";
import { messageSaying } from "./messageSaying";
import type { ChatItem } from "./types";
import type { useChatFind } from "./useChatFind";
import { findEntry } from "./useReaderScroll";

/** A search across sessions led here: once the conversation is in, find opens on the words it found. */
export function useChatJump({
  sessionId,
  items,
  ready,
  whole,
  scrollRef,
  search,
  setFollow,
}: {
  sessionId: string;
  items: ChatItem[];
  ready: boolean;
  /** All of the conversation is on the page, so nothing more comes in above the place jumped to. */
  whole: boolean;
  scrollRef: RefObject<HTMLElement | null>;
  search: ReturnType<typeof useChatFind>["search"];
  setFollow: (follow: boolean) => void;
}) {
  const jump = useUI((s) =>
    s.chatJump?.sessionId === sessionId && s.focusedSessionId === sessionId ? s.chatJump : null
  );
  const wholeRef = useRef(whole);
  wholeRef.current = whole;
  const loaded = ready && items.length > 0;
  useEffect(() => {
    if (!jump || !loaded) return;
    const id = messageSaying(items, jump.near)?.id;
    // Or the next line of a reply would pull the view back down.
    setFollow(false);
    uiStore.set({ chatJump: null, terminalFindOpen: true });
    const place = () => (wholeRef.current && scrollRef.current ? findEntry(scrollRef.current, id ?? "") : null);
    search(jump.text, id ? place : undefined);
  }, [jump, loaded, items, scrollRef, search, setFollow]);
}
