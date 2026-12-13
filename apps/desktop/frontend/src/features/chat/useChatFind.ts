import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

// The names the two highlights are styled under in globals.css.
const ALL = "chat-find";
const CURRENT = "chat-find-current";
// Past this many, more marks help nobody and cost a long conversation dearly.
const MAX_MATCHES = 2000;
const MUTATION_DEBOUNCE_MS = 150;

const highlights = (): HighlightRegistry | null =>
  typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : null;

function clearMarks() {
  highlights()?.delete(ALL);
  highlights()?.delete(CURRENT);
}

// Every place `query` appears in the text under `root`, ignoring case. A match
// is found within one run of text; one that straddles a change of styling isn't.
function findRanges(root: HTMLElement, query: string): Range[] {
  const needle = query.toLowerCase();
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue?.toLowerCase() ?? "";
    for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + needle.length);
      ranges.push(range);
      if (ranges.length >= MAX_MATCHES) return ranges;
    }
  }
  return ranges;
}

/**
 * Find in the chat. Matches are painted with the CSS highlight API over the
 * text already on screen, so nothing is re-rendered or wrapped to show them.
 * While open the root is watched for changes (a reply streaming in), and the
 * view only moves when the user asks for a match, not per streamed word.
 */
export function useChatFind(rootRef: RefObject<HTMLElement | null>, open: boolean) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const [mutations, setMutations] = useState(0);
  const [jump, setJump] = useState(0);
  const rangesRef = useRef<Range[]>([]);

  useEffect(() => {
    const root = rootRef.current;
    if (!open || !root) return;
    let timer: number | null = null;
    const observer = new MutationObserver(() => {
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        setMutations((n) => n + 1);
      }, MUTATION_DEBOUNCE_MS);
    });
    observer.observe(root, { childList: true, subtree: true, characterData: true });
    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [open, rootRef]);

  useEffect(() => {
    const root = rootRef.current;
    const reg = highlights();
    if (!open || !query || !root) {
      rangesRef.current = [];
      setCount(0);
      clearMarks();
      return;
    }
    const ranges = findRanges(root, query);
    rangesRef.current = ranges;
    setCount(ranges.length);
    if (ranges.length > 0) reg?.set(ALL, new Highlight(...ranges));
    else reg?.delete(ALL);
  }, [open, query, mutations, rootRef]);

  const current = count > 0 ? Math.min(index, count - 1) : -1;

  useEffect(() => {
    const range = rangesRef.current[current];
    if (!range) {
      highlights()?.delete(CURRENT);
      return;
    }
    highlights()?.set(CURRENT, new Highlight(range));
  }, [current, count, query, mutations]);

  useEffect(() => {
    if (jump === 0) return;
    rangesRef.current[current]?.startContainer.parentElement?.scrollIntoView({ block: "center" });
    // Only on a jump: `current` is read, not followed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jump]);

  useEffect(() => {
    if (open) return;
    setQuery("");
    setIndex(0);
    clearMarks();
  }, [open]);

  // Marks are page-wide, so they go with the panel.
  useEffect(() => clearMarks, []);

  const search = useCallback((next: string) => {
    setQuery(next);
    setIndex(0);
    setJump((n) => n + 1);
  }, []);

  const step = useCallback(
    (by: 1 | -1) => {
      if (count === 0) return;
      setIndex((current + by + count) % count);
      setJump((n) => n + 1);
    },
    [count, current]
  );

  return { query, search, step, current, count };
}
