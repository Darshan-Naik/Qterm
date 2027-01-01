import { MoreVertical } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Opens the context menu of the row it is in, for a finger: there is nothing to
 * right-click with, and what the row shows under the pointer never shows. It isn't
 * there for a mouse.
 */
export function TouchMenuButton({ label, className }: { label: string; className?: string }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      aria-haspopup="menu"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        const { right, bottom } = e.currentTarget.getBoundingClientRect();
        e.currentTarget.dispatchEvent(
          new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: right - 8, clientY: bottom - 8 })
        );
      }}
      className={cn(
        "focus-ring-inset hidden h-10 w-9 shrink-0 items-center justify-center rounded-md text-muted-foreground active:bg-hover pointer-coarse:flex",
        className
      )}
    >
      <MoreVertical className="size-4" />
    </button>
  );
}
