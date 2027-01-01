import { DragChip } from "@/components/DragChip";
import { useBars } from "./barContext";
import { followBarDrag, useDraggedBarItem } from "./barDrag";

/** The bar item being dragged, beside the pointer. */
export function BarDragChip() {
  const { items } = useBars();
  const id = useDraggedBarItem();
  const item = id ? items.get(id) : undefined;
  if (!item) return null;
  return (
    <DragChip follow={followBarDrag}>
      {item.icon}
      {item.title}
    </DragChip>
  );
}
