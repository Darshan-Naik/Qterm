import { useCallback, useRef, type UIEvent } from "react";

/**
 * Keeps panes at the same place sideways: put `ref` and `onScroll` on each. One
 * that appears later starts where the others are.
 */
export function useSyncedScroll() {
  const panes = useRef(new Set<HTMLElement>());
  const left = useRef(0);
  // Where each pane was put from here: the scroll event that follows is no news.
  const put = useRef(new WeakMap<HTMLElement, number>());

  const move = (pane: HTMLElement, to: number) => {
    if (pane.scrollLeft === to) return;
    pane.scrollLeft = to;
    // It may have stopped short.
    put.current.set(pane, pane.scrollLeft);
  };

  const ref = useCallback((pane: HTMLElement | null) => {
    if (!pane) return;
    const set = panes.current;
    set.add(pane);
    move(pane, left.current);
    return () => {
      set.delete(pane);
    };
  }, []);

  const onScroll = useCallback((event: UIEvent<HTMLElement>) => {
    const source = event.currentTarget;
    const expected = put.current.get(source);
    put.current.delete(source);
    if (expected === source.scrollLeft) return;
    left.current = source.scrollLeft;
    for (const pane of panes.current) if (pane !== source) move(pane, left.current);
  }, []);

  return { ref, onScroll };
}
