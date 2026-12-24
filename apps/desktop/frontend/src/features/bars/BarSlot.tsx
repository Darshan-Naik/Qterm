import { cn } from "@/lib/utils";
import { BarDropMark } from "./BarDropMark";
import { useBars, type BarItem } from "./barContext";
import { useDraggedBarItem } from "./barDrag";

/** One movable item in its place. */
export function BarSlot({ item, marked }: { item: BarItem; marked: boolean }) {
  const { onItemPointerDown } = useBars();
  const dragging = useDraggedBarItem() === item.id;
  return (
    <div
      data-bar-item={item.id}
      // A press inside the item's own popover bubbles here through React,
      // though it is elsewhere on screen: that is no drag of the item.
      onPointerDown={(e) => {
        if (e.currentTarget.contains(e.target as Node)) onItemPointerDown(e, item.id);
      }}
      // Some items draw nothing at times (no branch, no saved snippets).
      className={cn("titlebar-no-drag relative flex shrink-0 items-center empty:hidden", dragging && "opacity-40")}
    >
      {item.node}
      {marked ? <BarDropMark className="-left-[3px]" /> : null}
    </div>
  );
}
