import { createPortal } from "react-dom";
import { Check, EyeOff, Move, RotateCcw } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { BarItem } from "./barContext";
import { BAR_AREAS, type BarArea } from "./barLayout";

/** Where the menu was asked for, and on which item, if on one. */
export type BarsMenuAt = { x: number; y: number; itemId: string | null };

const mark = (on: boolean) => <Check aria-hidden className={cn("size-3.5 shrink-0", !on && "invisible")} />;

/**
 * The bars' right-click menu: the item under the pointer first, then a
 * checklist of every item. Anchored at the pointer rather than wrapped around
 * the bars, whose items have menus of their own.
 */
export function BarsMenu({
  open,
  at,
  items,
  areaOf,
  onOpenChange,
  onHiddenChange,
  onMove,
  onReset,
}: {
  open: boolean;
  at: BarsMenuAt;
  items: BarItem[];
  areaOf: (id: string) => BarArea | undefined;
  onOpenChange: (open: boolean) => void;
  onHiddenChange: (id: string, hidden: boolean) => void;
  onMove: (id: string, area: BarArea) => void;
  /** Absent while the bars are as they came. */
  onReset?: () => void;
}) {
  const item = items.find((candidate) => candidate.id === at.itemId);
  const current = item ? areaOf(item.id) : undefined;

  return (
    <DropdownMenu modal={false} open={open} onOpenChange={onOpenChange}>
      {createPortal(
        <DropdownMenuTrigger asChild>
          <span aria-hidden className="pointer-events-none fixed size-0" style={{ left: at.x, top: at.y }} />
        </DropdownMenuTrigger>,
        document.body
      )}
      <DropdownMenuContent
        align="start"
        sideOffset={2}
        className="max-w-72"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        {item ? (
          <>
            <DropdownMenuItem onSelect={() => onHiddenChange(item.id, true)}>
              <EyeOff className="size-3.5 text-muted-foreground" />
              <span className="truncate">Hide “{item.title}”</span>
            </DropdownMenuItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Move className="size-3.5 text-muted-foreground" />
                Move to
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {BAR_AREAS.map(({ area, label }) => (
                  <DropdownMenuItem
                    key={area}
                    onSelect={() => {
                      if (area !== current) onMove(item.id, area);
                    }}
                  >
                    {mark(area === current)}
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
          </>
        ) : null}
        {items.map(({ id, title, icon, hidden }) => (
          <DropdownMenuItem
            key={id}
            role="menuitemcheckbox"
            aria-checked={!hidden}
            onSelect={(e) => {
              // Stays open, so several can be switched in one go.
              e.preventDefault();
              onHiddenChange(id, !hidden);
            }}
          >
            {mark(!hidden)}
            {icon}
            <span className="truncate">{title}</span>
          </DropdownMenuItem>
        ))}
        {onReset ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onReset}>
              <RotateCcw className="size-3.5 text-muted-foreground" />
              Reset layout
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
