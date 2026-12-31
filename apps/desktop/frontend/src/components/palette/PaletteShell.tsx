import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { PaletteHints, type PaletteHint } from "./PaletteHints";

export type PaletteRows = {
  activeIndex: number;
  setActiveIndex: (index: number) => void;
  /** The id a row must have, for a screen reader to follow the picked one. */
  optionId: (index: number) => string;
};

/**
 * A palette with rows of its own: the search, its keys, the list and the line
 * of hints. A row is `role="option"` with `data-palette-index` and `optionId`.
 */
export function PaletteShell({
  open,
  onOpenChange,
  label,
  query,
  onQueryChange,
  placeholder,
  status,
  action,
  itemCount,
  onSubmit,
  hints,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  query: string;
  onQueryChange: (query: string) => void;
  placeholder: string;
  /** A word or a count at the end of the search. */
  status?: ReactNode;
  /** A control after it. */
  action?: ReactNode;
  itemCount: number;
  onSubmit: (index: number) => void;
  hints?: readonly PaletteHint[];
  children: (rows: PaletteRows) => ReactNode;
}) {
  const [picked, setActiveIndex] = useState(0);
  // Fewer rows than there were when it was picked.
  const activeIndex = Math.max(0, Math.min(picked, itemCount - 1));
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-${index}`;
  const reset = useRef(onQueryChange);
  reset.current = onQueryChange;

  // Before it is painted, so it never shows what was typed last time.
  useLayoutEffect(() => {
    if (open) reset.current("");
  }, [open]);
  useLayoutEffect(() => setActiveIndex(0), [open, query]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-palette-index="${activeIndex}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIndex]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const by = event.key === "ArrowDown" ? 1 : -1;
      if (itemCount > 0) setActiveIndex((activeIndex + by + itemCount) % itemCount);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (itemCount > 0) onSubmit(activeIndex);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent position="top" showClose={false} aria-describedby={undefined}>
        <DialogTitle className="sr-only">{label}</DialogTitle>
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border/60 pl-3.5 pr-3">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            role="combobox"
            aria-label={label}
            aria-expanded
            aria-controls={listId}
            aria-activedescendant={itemCount > 0 ? optionId(activeIndex) : undefined}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
          {status != null ? (
            <span className="flex shrink-0 items-center gap-1.5 text-meta tabular-nums text-muted-foreground">
              {status}
            </span>
          ) : null}
          {action}
        </div>
        <div
          ref={listRef}
          id={listId}
          role="listbox"
          aria-label={label}
          className="min-h-0 max-h-[50vh] flex-1 overflow-y-auto p-1.5"
        >
          {children({ activeIndex, setActiveIndex, optionId })}
        </div>
        <PaletteHints hints={hints} />
      </DialogContent>
    </Dialog>
  );
}
