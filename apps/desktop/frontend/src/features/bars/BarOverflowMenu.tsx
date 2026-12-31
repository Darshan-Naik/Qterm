import type { ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { BarPlacementContext, type BarPlacement } from "@/components/bar-item";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBars } from "./barContext";

const PLACEMENT: BarPlacement = { side: "bottom", align: "end" };

/** The title bar items there is no room for, still there to use. */
export function BarOverflowMenu({ ids, children }: { ids: readonly string[]; children?: ReactNode }) {
  const { items, onContextMenu } = useBars();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          title="More"
          aria-label="More title bar items"
          className="size-7 shrink-0 text-muted-foreground titlebar-no-drag data-[state=open]:bg-accent data-[state=open]:text-accent-foreground"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="flex w-auto max-w-[22rem] flex-wrap items-center gap-1 p-1.5" onContextMenu={onContextMenu}>
        <BarPlacementContext value={PLACEMENT}>
          {children}
          {ids.map((id) => (
            <div key={id} data-bar-item={id} className="flex shrink-0 items-center empty:hidden">
              {items.get(id)?.node}
            </div>
          ))}
        </BarPlacementContext>
      </PopoverContent>
    </Popover>
  );
}
