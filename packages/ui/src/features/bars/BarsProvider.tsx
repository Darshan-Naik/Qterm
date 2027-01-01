import { useCallback, useMemo, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { saveBarLayout, useUI } from "@/store/ui";
import { BarDragChip } from "./BarDragChip";
import { BarsMenu, type BarsMenuAt } from "./BarsMenu";
import { BarsContext, type Bars } from "./barContext";
import { startBarDrag } from "./barDrag";
import { BAR_AREAS, placeBarItem, resolveBarAreas, setBarItemHidden, type BarArea } from "./barLayout";
import { saveOwnVisibility } from "./barRegistry";
import { useBarItems } from "./useBarItems";

/**
 * Holds what the title bar and the bottom bar share: the items the user can
 * hide, move between them and reorder, the drag that does it, and the
 * right-click menu. The navigation, sidebar and update buttons aren't items:
 * they stay put.
 */
export function BarsProvider({ children }: { children: ReactNode }) {
  const list = useBarItems();
  const layout = useUI((s) => s.barLayout);
  const items = useMemo(() => new Map(list.map((item) => [item.id, item])), [list]);
  const areas = useMemo(() => resolveBarAreas(list, layout), [list, layout]);

  const [menuOpen, setMenuOpen] = useExclusiveMenu("bars-menu");
  // Kept once closed, so the menu doesn't change as it fades out.
  const [menuAt, setMenuAt] = useState<BarsMenuAt>({ x: 0, y: 0, itemId: null });

  const onContextMenu = useCallback(
    (event: MouseEvent<HTMLElement>) => {
      const from = event.target as HTMLElement;
      // Handled by a menu further in, or bubbling through React from an item's
      // open popover, which is elsewhere on screen.
      if (event.defaultPrevented || !event.currentTarget.contains(from)) return;
      event.preventDefault();
      event.stopPropagation();
      const itemId = from.closest<HTMLElement>("[data-bar-item]")?.dataset.barItem ?? null;
      setMenuAt({ x: event.clientX, y: event.clientY, itemId });
      setMenuOpen(true);
    },
    [setMenuOpen]
  );

  const move = useCallback(
    (id: string, area: BarArea, beforeId: string | null) =>
      void saveBarLayout(placeBarItem(layout, areas, id, area, beforeId)),
    [layout, areas]
  );

  const onItemPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>, id: string) =>
      startBarDrag(event, id, ({ area, beforeId }) => move(id, area, beforeId)),
    [move]
  );

  const bars = useMemo<Bars>(
    () => ({ items, areas, onContextMenu, onItemPointerDown }),
    [items, areas, onContextMenu, onItemPointerDown]
  );
  const setHidden = (id: string, hidden: boolean) => {
    if (!saveOwnVisibility(id, !hidden)) void saveBarLayout(setBarItemHidden(layout, id, hidden));
  };
  const reset = () => {
    void saveBarLayout(null);
    for (const item of list) if (item.hidden) saveOwnVisibility(item.id, true);
  };
  const changed = Object.keys(layout?.areas ?? {}).length > 0 || list.some((item) => item.hidden);

  return (
    <BarsContext value={bars}>
      {children}
      <BarDragChip />
      <BarsMenu
        open={menuOpen}
        at={menuAt}
        items={list}
        areaOf={(id) => BAR_AREAS.find(({ area }) => areas[area].includes(id))?.area}
        onOpenChange={setMenuOpen}
        onHiddenChange={setHidden}
        onMove={(id, area) => move(id, area, null)}
        onReset={changed ? reset : undefined}
      />
    </BarsContext>
  );
}
