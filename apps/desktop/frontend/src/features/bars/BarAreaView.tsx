import { useMemo } from "react";
import { BarPlacementContext, type BarPlacement } from "@/components/bar-item";
import { cn } from "@/lib/utils";
import { BarDropMark } from "./BarDropMark";
import { BarSlot } from "./BarSlot";
import { shownBarItems, useBars } from "./barContext";
import { useBarDropTarget } from "./barDrag";
import type { BarArea } from "./barLayout";

/** One end of a bar: the movable items the user keeps there. */
export function BarAreaView({ area, className }: { area: BarArea; className?: string }) {
  const bars = useBars();
  const target = useBarDropTarget(area);
  const placement = useMemo<BarPlacement>(
    () => ({
      side: area.startsWith("top") ? "bottom" : "top",
      align: area.endsWith("left") ? "start" : "end",
    }),
    [area]
  );
  return (
    <BarPlacementContext value={placement}>
      <div data-bar-area={area} className={cn("relative flex items-center gap-1 self-stretch", className)}>
        {shownBarItems(bars, area).map((item) => (
          <BarSlot key={item.id} item={item} marked={target?.beforeId === item.id} />
        ))}
        {target && target.beforeId === null ? <BarDropMark className="-right-[3px]" /> : null}
      </div>
    </BarPlacementContext>
  );
}
