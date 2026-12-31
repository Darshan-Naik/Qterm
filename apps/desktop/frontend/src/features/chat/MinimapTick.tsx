import { memo } from "react";
import { cn } from "@/lib/utils";
import type { ChatMinimapEntry } from "./minimapEntries";

/** One message on the minimap. */
export const MinimapTick = memo(function MinimapTick({
  entry,
  active,
  onJump,
  onHint,
}: {
  entry: ChatMinimapEntry;
  active: boolean;
  onJump: (id: string) => void;
  /** The pointer or the focus came to it; null: it left. */
  onHint: (entry: ChatMinimapEntry | null, tick: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      aria-label={entry.prompt.slice(0, 80)}
      aria-current={active ? "true" : undefined}
      onClick={() => onJump(entry.id)}
      onPointerEnter={(e) => onHint(entry, e.currentTarget)}
      onFocus={(e) => {
        if (e.currentTarget.matches(":focus-visible")) onHint(entry, e.currentTarget);
      }}
      onBlur={(e) => onHint(null, e.currentTarget)}
      // Shrinks before it overflows, so a very long conversation still fits the strip.
      className="group/tick flex h-2.5 min-h-[3px] w-5 shrink items-center justify-end focus-visible:outline-none"
    >
      <span
        className={cn(
          "h-[2px] rounded-full transition-[width,background-color] group-hover/tick:w-4 group-hover/tick:bg-foreground group-focus-visible/tick:w-4 group-focus-visible/tick:bg-foreground",
          active ? "w-4 bg-foreground" : "w-2 bg-muted-foreground/45"
        )}
      />
    </button>
  );
});
