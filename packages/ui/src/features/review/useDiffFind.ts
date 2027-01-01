import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { DiffFile } from "@/features/diff";
import { HEADER, MAX_DIFF_MATCHES, occurrences, searchDiff, type DiffMatch } from "./diffFind";

// The names the two highlights are styled under in globals.css.
const ALL = "chat-find";
const CURRENT = "chat-find-current";
const REPAINT_MS = 80;

const NO_MATCHES: DiffMatch[] = [];

function setMark(name: string, ranges: Range[]) {
  if (ranges.length > 0) CSS.highlights.set(name, new Highlight(...ranges));
  else CSS.highlights.delete(name);
}

/** A stretch of an element's text, across the coloured pieces it is made of. */
function rangeIn(element: Element, start: number, length: number): Range | null {
  const range = document.createRange();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let before = 0;
  let begun = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const end = before + (node.nodeValue?.length ?? 0);
    if (!begun && start < end) {
      range.setStart(node, start - before);
      begun = true;
    }
    if (begun && start + length <= end) {
      range.setEnd(node, start + length - before);
      return range;
    }
    before = end;
  }
  return null;
}

/**
 * Find in the changes review. Matches come from the diff (diffFind.ts); marks
 * are painted over the rows that are on the page. The file of the current match
 * has to be there and open: `currentPath`.
 */
export function useDiffFind({
  files,
  unfolded,
  root,
}: {
  files: readonly DiffFile[];
  /** Runs of unmodified lines opened up, by file. */
  unfolded: Readonly<Record<string, ReadonlySet<number>>>;
  /** What scrolls the files, each under its data-review-path. */
  root: RefObject<HTMLElement | null>;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  // Typing stays quick however much there is to look through.
  const searched = useDeferredValue(query);
  const matches = useMemo(
    () => (open && searched ? searchDiff(files, searched, unfolded) : NO_MATCHES),
    [open, searched, files, unfolded]
  );
  const count = matches.length;
  const current = count > 0 ? Math.min(index, count - 1) : -1;
  const target = matches[current] ?? null;

  // Set when a match was asked for, until it has been scrolled to: its file may
  // have to be put on the page first.
  const wanted = useRef(false);

  const paint = useCallback(() => {
    const needle = searched.toLowerCase();
    const all: Range[] = [];
    const now: Range[] = [];
    for (const path of new Set(matches.map((match) => match.path))) {
      const element = root.current?.querySelector(`[data-review-path="${CSS.escape(path)}"]`);
      // A header's text is in pieces that follow on from one another; a line's
      // is there twice when both sides of a split show it.
      let inHeader = 0;
      for (const text of element?.querySelectorAll("[data-find-text]") ?? []) {
        const row = Number(text.closest("[data-diff-row]")?.getAttribute("data-diff-row") ?? HEADER);
        const isTarget = target?.path === path && target.row === row;
        const starts = occurrences(text.textContent ?? "", needle);
        const first = row === HEADER ? inHeader : 0;
        starts.forEach((start, i) => {
          const range = rangeIn(text, start, needle.length);
          if (range) (isTarget && target.nth === first + i ? now : all).push(range);
        });
        if (row === HEADER) inHeader += starts.length;
      }
    }
    setMark(ALL, all);
    setMark(CURRENT, now);
    if (wanted.current && now.length > 0) {
      wanted.current = false;
      now[0].startContainer.parentElement?.scrollIntoView({ block: "center", inline: "nearest" });
    }
  }, [root, matches, searched, target]);

  useEffect(() => {
    const element = root.current;
    if (!element || matches.length === 0) return;
    // After the match's file has been drawn, and again as rows come and go.
    let timer: number | null = null;
    const frame = requestAnimationFrame(paint);
    const observer = new MutationObserver(() => {
      timer ??= window.setTimeout(() => {
        timer = null;
        paint();
      }, REPAINT_MS);
    });
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
      setMark(ALL, []);
      setMark(CURRENT, []);
    };
  }, [root, matches, paint]);

  const search = useCallback((next: string) => {
    setQuery(next);
    setIndex(0);
    wanted.current = true;
  }, []);

  const step = (by: 1 | -1) => {
    if (count === 0) return;
    wanted.current = true;
    setIndex((current + by + count) % count);
    // The only match there is, asked for again.
    if (count === 1) paint();
  };

  const close = () => {
    setOpen(false);
    setQuery("");
    setIndex(0);
    wanted.current = false;
  };

  return {
    open,
    show: useCallback(() => setOpen(true), []),
    query,
    search,
    step,
    close,
    current,
    count,
    capped: count >= MAX_DIFF_MATCHES,
    currentPath: target?.path ?? null,
  };
}
