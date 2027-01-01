import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

// The names the two highlights are styled under in globals.css.
const ALL = "chat-find";
const CURRENT = "chat-find-current";
// Past this many, more marks help nobody and cost a long conversation dearly.
const MAX_MATCHES = 2000;
const MUTATION_DEBOUNCE_MS = 150;
// How long a jump waits for its match to be on the page: opening find mounts
// the whole conversation. Later than this, the reader has moved on.
const JUMP_WAIT_MS = 3000;

const highlights = (): HighlightRegistry | null =>
  typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : null;

function clearMarks() {
  highlights()?.delete(ALL);
  highlights()?.delete(CURRENT);
}

// Lowered, with typographic quotes made straight; positions stay the same.
const foldText = (text: string) => text.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"');

// Every place `query` appears in the text under `root`, ignoring case. A match
// is found within one run of text; one that straddles a change of styling isn't.
function findRanges(root: HTMLElement, query: string): Range[] {
  const needle = foldText(query);
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = foldText(node.nodeValue ?? "");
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
export function useChatFind(
  rootRef: RefObject<HTMLElement | null>,
  open: boolean,
  /** Called before the view goes to a match. */
  onGo?: () => void,
  /** False while it is kept behind something else: the marks are page-wide, so they wait. */
  shown = true
) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const [count, setCount] = useState(0);
  const [mutations, setMutations] = useState(0);
  const [jump, setJump] = useState(0);
  const rangesRef = useRef<Range[]>([]);
  const shownRef = useRef<{ query: string; node: Node; offset: number } | null>(null);
  const pendingRef = useRef<{ until: number; within?: () => Element | null } | null>(null);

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
    if (!shown) return;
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
    // Earlier messages came onto the page: the same match, further down the list.
    const was = shownRef.current;
    if (was?.query === query) {
      const at = ranges.findIndex((r) => r.startContainer === was.node && r.startOffset === was.offset);
      if (at >= 0) setIndex(at);
    }
    if (ranges.length > 0) reg?.set(ALL, new Highlight(...ranges));
    else reg?.delete(ALL);
  }, [open, query, mutations, rootRef, shown]);

  const current = count > 0 ? Math.min(index, count - 1) : -1;

  useEffect(() => {
    if (!shown) return;
    const range = rangesRef.current[current];
    shownRef.current = range ? { query, node: range.startContainer, offset: range.startOffset } : null;
    if (!range) {
      highlights()?.delete(CURRENT);
      return;
    }
    highlights()?.set(CURRENT, new Highlight(range));
  }, [current, count, query, mutations, shown]);

  // Once per jump asked for, however many renders its match takes to turn up.
  useEffect(() => {
    const pending = pendingRef.current;
    if (!open || !pending) return;
    if (Date.now() > pending.until) {
      pendingRef.current = null;
      return;
    }
    let at = current;
    if (pending.within) {
      const place = pending.within();
      if (!place) return;
      onGo?.();
      at = rangesRef.current.findIndex((r) => place.contains(r.startContainer));
      // Styling broke the words up: the place itself is what there is to show.
      if (at < 0) place.scrollIntoView({ block: "start" });
      else setIndex(at);
    } else if (at < 0) return;
    else onGo?.();
    pendingRef.current = null;
    rangesRef.current[at]?.startContainer.parentElement?.scrollIntoView({ block: "center" });
  }, [open, jump, current, count, mutations, onGo]);

  useEffect(() => {
    if (open) return;
    setQuery("");
    setIndex(0);
    clearMarks();
  }, [open]);

  // Marks are page-wide, so they go when the panel does.
  useEffect(() => (shown ? clearMarks : undefined), [shown]);

  // `within` is where to start, for a search that means one place: the first
  // match there, else the place itself. Null until it is on the page.
  const search = useCallback((next: string, within?: () => Element | null) => {
    pendingRef.current = { until: Date.now() + JUMP_WAIT_MS, within };
    setQuery(next);
    setIndex(0);
    setJump((n) => n + 1);
  }, []);

  const step = useCallback(
    (by: 1 | -1) => {
      if (count === 0) return;
      pendingRef.current = { until: Date.now() + JUMP_WAIT_MS };
      setIndex((current + by + count) % count);
      setJump((n) => n + 1);
    },
    [count, current]
  );

  return { query, search, step, current, count };
}
