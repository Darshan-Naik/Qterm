import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type RefObject } from "react";
import { MOTION_DURATION_FAST, MOTION_DURATION_NORMAL, MOTION_EASE, readMotionLevel } from "@/lib/motion";

const TAB = "[data-pane-tab],[data-file-tab]";
const idOf = (tab: HTMLElement) => tab.dataset.paneTab ?? tab.dataset.fileTab ?? "";
const tabsIn = (strip: HTMLElement | null) => [...(strip?.querySelectorAll<HTMLElement>(TAB) ?? [])];

/** The arrow keys go along the strip and open nothing; Return does that. */
export function onStripKeyDown(e: KeyboardEvent<HTMLElement>) {
  const target = e.target as HTMLElement;
  if (!target.matches(TAB)) return;
  const tabs = tabsIn(e.currentTarget);
  const at = tabs.indexOf(target);
  const to = {
    ArrowRight: (at + 1) % tabs.length,
    ArrowLeft: (at - 1 + tabs.length) % tabs.length,
    Home: 0,
    End: tabs.length - 1,
  }[e.key];
  if (at === -1 || to === undefined) return;
  e.preventDefault();
  tabs[to].focus();
}

/**
 * Tabs that open, close, move or are pinned glide along the strip instead of
 * jumping, and the front one is kept in view. `order` is the strip's tabs as text.
 */
export function useTabStrip(strip: RefObject<HTMLElement | null>, order: string, front: string) {
  const lefts = useRef<Map<string, number> | null>(null);

  useLayoutEffect(() => {
    const before = lefts.current;
    const tabs = tabsIn(strip.current);
    lefts.current = new Map(tabs.map((tab) => [idOf(tab), tab.offsetLeft]));
    if (!before || readMotionLevel() !== "full") return;
    const closing = tabs.length < before.size;
    const easing = `cubic-bezier(${MOTION_EASE.join(",")})`;
    for (const tab of tabs) {
      const was = before.get(idOf(tab));
      if (was === undefined) {
        tab.animate([{ opacity: 0, transform: "translateX(-8px)" }, {}], {
          duration: MOTION_DURATION_FAST * 1000,
          easing,
        });
        continue;
      }
      // Still gliding from the last change: it goes on from where it is seen.
      const seen = new DOMMatrixReadOnly(getComputedStyle(tab).transform).m41;
      const from = was + seen - tab.offsetLeft;
      if (Math.abs(from) < 1) continue;
      tab.animate([{ transform: `translateX(${from}px)` }, { transform: "none" }], {
        duration: (closing ? MOTION_DURATION_FAST : MOTION_DURATION_NORMAL) * 1000,
        easing,
      });
    }
  }, [strip, order]);

  // A tab brought forward from elsewhere may sit past the edge of a full strip.
  useEffect(() => {
    tabsIn(strip.current)
      .find((tab) => idOf(tab) === front)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [strip, order, front]);
}
