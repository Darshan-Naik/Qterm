import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { useBars, shownBarItems } from "./barContext";
import { useDraggedBarItem } from "./barDrag";
import type { BarArea } from "./barLayout";
import { titleBarOverflow, type TitleBarOverflow } from "./titleBarOverflow";

const NOTHING: TitleBarOverflow = { ids: [], hideNav: false };
/** An item not drawn yet: an icon button. */
const ICON_BUTTON = 28;

/**
 * What the title bar has no room for now, measured as the window and the items
 * change. The parts it measures are marked in the bar: `data-bar-fixed` (left,
 * right) and `data-bar-nav`.
 */
export function useTitleBarFolds(header: RefObject<HTMLElement | null>): TitleBarOverflow {
  const bars = useBars();
  // Every place an item can be dropped is there while one is dragged.
  const dragging = useDraggedBarItem() !== null;
  const [folds, setFolds] = useState(NOTHING);
  // A folded item is measured no more, so its width is kept from when it was drawn.
  const widths = useRef(new Map<string, number>());

  const measure = useCallback(() => {
    const el = header.current;
    if (!el) return;
    // The app is zoomed: rects are in the window's pixels, the layout in its own.
    const unit = el.offsetWidth / (el.getBoundingClientRect().width || 1);
    const widthOf = (part: Element | null) => (part ? Math.ceil(part.getBoundingClientRect().width * unit) : 0);
    for (const item of el.querySelectorAll<HTMLElement>("[data-bar-item]")) {
      widths.current.set(item.dataset.barItem!, widthOf(item));
    }
    const nav = widthOf(el.querySelector("[data-bar-nav]"));
    if (nav) widths.current.set("nav", nav);
    const style = getComputedStyle(el);
    const items = (area: BarArea) =>
      shownBarItems(bars, area).map(({ id }) => ({ id, width: widths.current.get(id) ?? ICON_BUTTON }));
    const fixed = (side: string) =>
      [...el.querySelectorAll(`[data-bar-fixed="${side}"]`)].reduce((sum, part) => sum + widthOf(part), 0);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const next = dragging
      ? NOTHING
      : titleBarOverflow({
          available: Math.floor(el.clientWidth - padding),
          left: fixed("left"),
          nav: widths.current.get("nav") ?? 0,
          right: fixed("right"),
          leftItems: items("top-left"),
          rightItems: items("top-right"),
        });
    setFolds((now) => (now.hideNav === next.hideNav && now.ids.join() === next.ids.join() ? now : next));
  }, [bars, dragging, header]);

  useLayoutEffect(() => {
    measure();
    const el = header.current;
    if (!el) return;
    const resized = new ResizeObserver(measure);
    resized.observe(el);
    // A longer branch name, a usage pill that appears.
    const changed = new MutationObserver(measure);
    changed.observe(el, { childList: true, subtree: true, characterData: true });
    return () => {
      resized.disconnect();
      changed.disconnect();
    };
  }, [measure, header]);

  return folds;
}
